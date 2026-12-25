import axios from 'axios'
import { ElMessage } from 'element-plus'
import { useUserStore } from '@/stores/user'
import router from '@/router'

// 简单的内存缓存
const cache = new Map()
const CACHE_DURATION = 5 * 60 * 1000 // 5分钟

// 供登出/切换账号时清空缓存，避免下一个用户读到上一个用户的数据
export function clearCache() {
  cache.clear()
}

// 401 正在跳转登录页的标记（防并发重复跳转）
let redirectingToLogin = false

// 冷启动自动重试：Render 免费实例唤醒期间，首个请求通常超时或 502/503/504。
// GET（幂等）按退避间隔自动重试，总覆盖约 60s 冷启动窗口；写操作永不重试。
const RETRY_DELAYS = [4000, 8000, 16000]
const RETRY_GATEWAY_STATUS = [502, 503, 504]
let wakingTipShown = false

function isRetryableGet(error) {
  const cfg = error.config
  if (!cfg || (cfg.method || '').toLowerCase() !== 'get') return false
  if ((cfg._retryCount || 0) >= RETRY_DELAYS.length) return false
  if (!error.response) return true // 网络错误 / 超时（ECONNABORTED）
  return RETRY_GATEWAY_STATUS.includes(error.response.status)
}

// 并发多个 GET 同时失败时只提示一次，避免弹窗刷屏
function showWakingTip() {
  if (wakingTipShown) return
  wakingTipShown = true
  ElMessage.info('后端服务唤醒中，正在自动重试…')
  setTimeout(() => { wakingTipShown = false }, 30000)
}

// 登录过期/失效的统一处理：登出（连带清空 GET 缓存）+ 跳登录（携带回跳地址）+ 提示
function handleExpired() {
  if (redirectingToLogin) return
  redirectingToLogin = true
  const userStore = useUserStore()
  userStore.logout()
  const current = router.currentRoute.value.fullPath
  router.push({ path: '/login', query: { redirect: current } })
  ElMessage.error('登录已过期，请重新登录')
  setTimeout(() => { redirectingToLogin = false }, 2000)
}

const request = axios.create({
  // 生产环境通过 VITE_API_BASE_URL 指定后端地址，本地开发走 /api 由 vite 代理
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 8000
})

// 请求拦截器：过期前置拦截 + 缓存支持
request.interceptors.request.use(
  (config) => {
    const userStore = useUserStore()

    // 登录态已过期：先于一切处理（含 GET 缓存查找）拦截——
    // 否则过期会话会命中内存缓存直接吃伪响应，请求根本不发，
    // 永远感知不到过期（修复"过期后浏览类页面无任何反应"的前端侧根因）
    if (userStore.token && userStore.isTokenExpired) {
      handleExpired()
      return Promise.reject(new Error('登录已过期'))
    }

    // 缓存 GET 请求
    if (config.method === 'get') {
      const cacheKey = `${config.url}?${JSON.stringify(config.params)}`
      const cached = cache.get(cacheKey)
      if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
        // 打上来自缓存的标记，避免响应拦截器刷新时间戳造成热点 key 永不过期
        config._fromCache = true
        config.adapter = () => Promise.resolve({
          data: cached.data,
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          request: {}
        })
      }
    }

    if (userStore.token) {
      config.headers['Authorization'] = `Bearer ${userStore.token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

request.interceptors.response.use(
  (response) => {
    const res = response.data

    // 缓存成功的 GET 请求响应（来自缓存的伪响应不重写，避免滑动过期）
    if (response.config.method === 'get' && res.code === 200 && !response.config._fromCache) {
      const cacheKey = `${response.config.url}?${JSON.stringify(response.config.params)}`
      cache.set(cacheKey, {
        data: res,
        timestamp: Date.now()
      })
    }

    // 写操作成功后清空 GET 缓存，避免发评/删评/评分后的重新拉取拿到旧数据
    if (response.config.method !== 'get' && res.code === 200) {
      cache.clear()
    }

    if (res.code !== 200) {
      // 登录态失效（后端兜底返回的业务码 401）：统一走过期处理
      if (res.code === 401) {
        handleExpired()
        return Promise.reject(new Error('登录已过期'))
      }

      ElMessage.error(res.msg || '请求失败')
      return Promise.reject(new Error(res.msg || '请求失败'))
    }
    return res
  },

  (error) => {
    // 冷启动/瞬时网络故障：幂等 GET 自动退避重试，用户无需手动刷新
    if (isRetryableGet(error)) {
      const cfg = error.config
      const delay = RETRY_DELAYS[cfg._retryCount || 0]
      cfg._retryCount = (cfg._retryCount || 0) + 1
      showWakingTip()
      return new Promise(resolve => setTimeout(resolve, delay)).then(() => request(cfg))
    }

    if (error.response) {
      if (error.response.status === 401) {
        // 并发多个请求同时 401 时由 handleExpired 去重，避免重复弹窗和重复跳转
        handleExpired()
      } else {
        ElMessage.error(error.response.data?.msg || '网络错误')
      }
    } else {
      ElMessage.error('网络连接失败')
    }
    return Promise.reject(error)
  }
)

export default request
