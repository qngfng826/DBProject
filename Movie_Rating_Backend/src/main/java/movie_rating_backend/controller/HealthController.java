package movie_rating_backend.controller;

import movie_rating_backend.utils.Result;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 健康检查端点：供外部监控（UptimeRobot 保活、部署平台健康检查）使用。
 * SecurityConfig 中 permitAll 且不限方法——监控服务的 HEAD 探测与 GET 探测都返回 200
 * （Spring MVC 对 HEAD 自动复用 GET 映射、返回空响应体）。
 * 不依赖数据库/Redis，保证监控结果只反映服务进程本身的可用性。
 */
@RestController
@RequestMapping("/api/health")
public class HealthController {

    @GetMapping
    public Result<String> health() {
        return Result.success("UP");
    }
}
