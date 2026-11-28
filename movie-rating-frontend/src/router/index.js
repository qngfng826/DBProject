import { createRouter, createWebHistory } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { ElMessage } from 'element-plus'

const routes = [
  {
    path: '/login',
    component: () => import('@/views/Login.vue'),
    meta: { public: true }
  },
  {
    path: '/register',
    component: () => import('@/views/Register.vue'),
    meta: { public: true }
  },
  {
    path: '/',
    component: () => import('@/views/Layout.vue'),
    children: [
      { path: '', component: () => import('@/views/Home.vue'), meta: { public: true } },
      { path: 'movies', component: () => import('@/views/MovieList.vue'), meta: { public: true } },
      { path: 'movie/:id', component: () => import('@/views/MovieDetail.vue'), meta: { public: true } },
      { path: 'actors', component: () => import('@/views/ActorList.vue'), meta: { public: true } },
      { path: 'actor/:id', component: () => import('@/views/ActorDetail.vue'), meta: { public: true } },
      { path: 'directors', component: () => import('@/views/DirectorList.vue'), meta: { public: true } },
      { path: 'director/:id', component: () => import('@/views/DirectorDetail.vue'), meta: { public: true } },
      { path: 'my-rating', component: () => import('@/views/MyRating.vue'), meta: { requiresAuth: true } },
      { path: 'my-comment', component: () => import('@/views/MyComment.vue'), meta: { requiresAuth: true } },
      { path: 'report', component: () => import('@/views/Report.vue'), meta: { public: true } }
    ]
    // 父级不再声明 public:true——vue-router 4 会把父级 meta 合并进全部子路由，
    // 曾把 requiresAuth 守卫短路成死代码（2026-11-21 的修复因它无效）；
    // 现在由每个子路由显式声明自己的可见性
  },
  {
    path: '/admin',
    component: () => import('@/views/AdminLayout.vue'),
    meta: { admin: true },
    children: [
      { path: 'movie', component: () => import('@/views/admin/MovieManage.vue') },
      { path: 'actor', component: () => import('@/views/admin/ActorManage.vue') },
      { path: 'director', component: () => import('@/views/admin/DirectorManage.vue') },
      { path: 'user', component: () => import('@/views/admin/UserManage.vue') },
      { path: 'comment', component: () => import('@/views/admin/CommentManage.vue') }
    ]
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.beforeEach((to) => {
  const userStore = useUserStore()
  // 登录态判定包含 token 过期：过期/解析失败的 token 与未登录同样处理
  const needLogin = !userStore.token || userStore.isTokenExpired

  // 需要登录的用户页（我的评分/我的评论）：登录且未过期才放行
  if (to.meta.requiresAuth) {
    if (needLogin) return { path: '/login', query: { redirect: to.fullPath } }
    return true
  }
  // 管理后台：登录 + 未过期 + 管理员（admin 声明在父路由 /admin 上）
  if (to.matched.some(r => r.meta.admin)) {
    if (needLogin) return { path: '/login', query: { redirect: to.fullPath } }
    if (!userStore.isAdmin) {
      ElMessage.error('您没有权限访问该页面')
      return '/'
    }
    return true
  }
  // 游客可浏览的页面：链上任一路由记录显式声明 public 才放行
  if (to.matched.some(r => r.meta.public)) return true
  // 其余页面一律要求登录（未过期）
  if (needLogin) return { path: '/login', query: { redirect: to.fullPath } }
  return true
})

export default router
