package movie_rating_backend.filter;

import movie_rating_backend.utils.JwtUtil;
import movie_rating_backend.utils.UserContextHolder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;

/**
 * 把 JWT 解析接入 Spring Security 过滤链：
 * 请求头携带有效 Bearer token 时，将认证信息放入 SecurityContext，
 * 使 SecurityConfig 中 anyRequest().authenticated() 规则能通过。
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    @Autowired
    private JwtUtil jwtUtil;

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String token = request.getHeader("Authorization");

        if (token != null && token.startsWith("Bearer ")) {
            boolean valid = false;
            try {
                token = token.substring(7);
                if (jwtUtil.validateToken(token)) {
                    Integer userId = jwtUtil.getUserId(token);
                    String role = jwtUtil.getRole(token);

                    // 供 RatingController 等使用 UserContextHolder 的地方获取用户 id
                    UserContextHolder.setUserId(userId);

                    // 设置用户角色权限；旧 token 没有 role claim（getRole 返回 null），
                    // 回退用 username 判断管理员，与 UserServiceImpl.login 的判定规则一致
                    boolean isAdmin = "admin".equals(role) || "admin".equals(jwtUtil.getUsername(token));
                    java.util.List<org.springframework.security.core.authority.SimpleGrantedAuthority> authorities;
                    if (isAdmin) {
                        authorities = java.util.Collections.singletonList(
                            new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ADMIN")
                        );
                    } else {
                        authorities = java.util.Collections.singletonList(
                            new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_USER")
                        );
                    }

                    UsernamePasswordAuthenticationToken authentication =
                            new UsernamePasswordAuthenticationToken(
                                    userId, null, authorities);
                    SecurityContextHolder.getContext().setAuthentication(authentication);
                    valid = true;
                }
            } catch (Exception ignored) {
                // token 无效或过期：落到下方统一 401
            }

            // 携带了失效/非法 token 的请求不再静默放行：即便命中 permitAll 的公开接口
            // 也返回 401，强制前端重新登录（2026-11-28 修复"登录过期后浏览类页面
            // 永无 401 信号、不触发重新登录"的问题）。游客不带 token，不受影响。
            // 登录/注册接口豁免，避免过期 token 妨碍重新登录本身。
            if (!valid) {
                String uri = request.getRequestURI();
                boolean authFreePath = "/api/login".equals(uri) || "/api/register".equals(uri);
                if (!authFreePath) {
                    response.setStatus(401);
                    response.setContentType("application/json;charset=UTF-8");
                    response.getWriter().write("{\"code\":401, \"message\":\"未登录或登录失效\"}");
                    return;
                }
            }
        }

        try {
            filterChain.doFilter(request, response);
        } finally {
            // 线程复用前清理 ThreadLocal（过滤器在拦截器 afterCompletion 之后才结束）
            UserContextHolder.clear();
        }
    }
}
