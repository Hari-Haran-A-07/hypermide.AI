// Mock for @nestjs/terminus ESM package during Jest unit testing
export class HealthIndicatorService {
  check(key: string) {
    return {
      up: (data?: any) => ({ [key]: { status: 'up', ...data } }),
      down: (data?: any) => ({ [key]: { status: 'down', ...data } }),
    };
  }
}

export class TerminusModule {}
