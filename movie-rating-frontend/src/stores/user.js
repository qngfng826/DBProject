import { defineStore } from 'pinia'
import request, { clearCache } from '@/api/request'

// 解析 JWT payload 段的过期时间（exp 秒 → 毫秒）；解析失败返回 null。
// 前端仅用 exp 做登录态的 UX 校验（不验签），安全性由后端验签保证
function parseTokenExp(token) {
  if (!token) return null
  try {
    const payload = token.split('.')[1]
    if (!payload) return null
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const claims = JSON.parse(atob(padded))
    return typeof claims.exp === 'number' ? claims.exp * 1000 : null
  } catch (e) {
    return null
  }
}

// state 初始化时同步恢复 localStorage 里的用户信息：
// 路由守卫先于 App.vue 的 onMounted 执行，若在这里不恢复，硬刷新 /admin 会被误判非管理员踢回首页
function restoreUserInfo() {
  try {
    const parsed = JSON.parse(localStorage.getItem('userInfo'))
    return parsed || {}
  } catch (e) {
    return {}
  }
}

export const useUserStore = defineStore('user', {
  state: () => ({
    token: localStorage.getItem('token') || null,
    userInfo: restoreUserInfo() // 初始化为空对象
  }),

  getters: {
    // 登录态 = 有 token 且未过期。过期判断直接从 token 现算（自包含 exp），
    // 修复"token 过期后导航栏仍显示已登录、页面无任何过期感知"的问题
    isLogin(state) {
      return !!state.token && !this.isTokenExpired
    },
    // token 缺失 / exp 已过 / payload 解析失败，一律视为已过期
    isTokenExpired(state) {
      if (!state.token) return true
      const exp = parseTokenExp(state.token)
      return exp === null || exp <= Date.now()
    },
    isAdmin: (state) => state.userInfo?.username === 'admin' || state.userInfo?.role === 'admin'
    // 检查用户名或角色是否为 admin
  },

  actions: {
    async login(credentials) {
      try {
        const res = await request.post('/login', credentials) // 调用后端登录接口
        clearCache() // 清掉上个账号遗留的 GET 缓存，避免串号
        this.token = res.data.token // 存储 token
        this.userInfo = res.data.user || {} // 存储用户信息
        if (!this.userInfo.userId && this.userInfo.UserID) {
          this.userInfo.userId = this.userInfo.UserID
        }
        localStorage.setItem('token', this.token) // 持久化 token
        localStorage.setItem('userInfo', JSON.stringify(this.userInfo)) // 持久化用户信息
        return res // 返回响应数据
      } catch (error) {
        throw error // 抛出错误，让组件捕获处理
      }
    },
    async register(Data) {
      try {
        const res = await request.post('/register', Data) // 调用后端注册接口
        return res // 返回响应数据
      }
      catch (error) {
        throw error // 抛出错误，让组件捕获处理
      }
    },
    logout() {
      this.clearToken()
    },
    clearToken() {
      this.token = null
      this.userInfo = {}
      clearCache() // 用户级 GET 接口（我的评分/我的评论等）的缓存一并清空
      localStorage.removeItem('token')
      localStorage.removeItem('userInfo')
    },
    // 页面加载时读取并解析localStorage
    loadUserInfo() {
      const stored = localStorage.getItem('userInfo')
      if (stored) {
        try {
          const parsed = JSON.parse(stored)
          this.userInfo = parsed
          if (!parsed.userId && parsed.UserID) {
            this.userInfo.userId = parsed.UserID
          }
        } catch (e) {
          console.error('解析userInfo失败:', e)
          this.userInfo = {}
        }
      }
    }
  }
})