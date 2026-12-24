import { Injectable, Logger } from '@nestjs/common';
import { InjectRedis } from '@nestjs-modules/ioredis';
import Redis from 'ioredis';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetInMs: number;
  limit: number;
}

@Injectable()
export class RateLimiterService {
  private readonly logger = new Logger(RateLimiterService.name);

  private readonly LIMITS = {
    FREE: { rpm: 10, dailyMessages: 50, maxTokensPerMessage: 4096 },
    PREMIUM: { rpm: 30, dailyMessages: 500, maxTokensPerMessage: 16384 },
    PRO: { rpm: 60, dailyMessages: 1500, maxTokensPerMessage: 32768 },
    BYOK: { rpm: 120, dailyMessages: 5000, maxTokensPerMessage: 128000 },
    TEAM: { rpm: 300, dailyMessages: 10000, maxTokensPerMessage: 128000 },
    ENTERPRISE: { rpm: 1000, dailyMessages: 100000, maxTokensPerMessage: 200000 },
  };

  constructor(@InjectRedis() private redis: Redis) {}

  async checkRateLimit(
    userId: string,
    tier: keyof typeof this.LIMITS = 'FREE',
  ): Promise<RateLimitResult> {
    const limits = this.LIMITS[tier];
    const rpmKey = `rl:rpm:${userId}`;
    const dailyKey = `rl:daily:${userId}`;

    const [rpmCount, dailyCount] = await Promise.all([
      this.redis.incr(rpmKey),
      this.redis.incr(dailyKey),
    ]);

    // Set TTL on first request
    if (rpmCount === 1) await this.redis.expire(rpmKey, 60);
    if (dailyCount === 1) {
      const secondsUntilMidnight = this.secondsUntilMidnightUTC();
      await this.redis.expire(dailyKey, secondsUntilMidnight);
    }

    const rpmTtl = await this.redis.ttl(rpmKey);
    const rpmAllowed = rpmCount <= limits.rpm;
    const dailyAllowed = dailyCount <= limits.dailyMessages;
    const allowed = rpmAllowed && dailyAllowed;

    if (!allowed) {
      this.logger.warn(`Rate limit exceeded: user=${userId} tier=${tier} rpm=${rpmCount}/${limits.rpm} daily=${dailyCount}/${limits.dailyMessages}`);
    }

    return {
      allowed,
      remaining: Math.max(0, limits.rpm - rpmCount),
      resetInMs: rpmTtl * 1000,
      limit: limits.rpm,
    };
  }

  async checkTokenBudget(userId: string, estimatedTokens: number, tier: keyof typeof this.LIMITS = 'FREE'): Promise<boolean> {
    const limits = this.LIMITS[tier];
    return estimatedTokens <= limits.maxTokensPerMessage;
  }

  private secondsUntilMidnightUTC(): number {
    const now = new Date();
    const midnight = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    return Math.floor((midnight.getTime() - now.getTime()) / 1000);
  }
}
