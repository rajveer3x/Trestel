export function readConfig(env: NodeJS.ProcessEnv) {
  function port(key: string, fallback: number) {
    const value = env[key] ?? String(fallback);
    if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) {
      throw new Error(`Invalid ${key}`);
    }
    return Number(value);
  }

  function password(key: string) {
    const value = env[key];
    if (!value?.trim() || /[\r\n]/.test(value)) throw new Error(`Invalid ${key}`);
    return value;
  }

  return {
    postgres: { port: port("TRESTEL_PG_PORT", 5432), password: password("POSTGRES_PASSWORD") },
    redis: { port: port("TRESTEL_REDIS_PORT", 6379), password: password("REDIS_PASSWORD") },
  };
}

export type Config = ReturnType<typeof readConfig>;
