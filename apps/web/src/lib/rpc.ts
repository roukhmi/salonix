import { apiErrorCode, type ApiResult, type RpcErrorLike } from "@salonix/api";

interface UntypedRpcClient {
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: RpcErrorLike | null }>;
}

/** Optional RPC arguments are omitted rather than sent as null (SQL defaults apply). */
export function withoutEmpty(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(args).filter(([, value]) => value !== null && value !== undefined),
  );
}

/**
 * Calls a Phase 3 RPC (docs/database/phase-3-contracts.md) as the client's user and returns an
 * `ApiResult`, like the `@salonix/api` wrappers: data, or one stable error code. The functions
 * may be missing from the generated database types, so the call is untyped here and `T` comes
 * from the contract types in `@/lib/marketplace-types`.
 */
export async function callRpc<T>(
  client: object,
  fn: string,
  args: Record<string, unknown> = {},
): Promise<ApiResult<T>> {
  try {
    const { data, error } = await (client as UntypedRpcClient).rpc(fn, withoutEmpty(args));
    if (error) {
      const code = apiErrorCode(error);
      if (code === "UNKNOWN") console.error(`[rpc] ${fn} failed`, error.code, error.message);
      return { ok: false, code };
    }
    if (data === null || data === undefined) return { ok: false, code: "UNKNOWN" };
    return { ok: true, data: data as T };
  } catch (error) {
    console.error(`[rpc] ${fn} failed`, error);
    return { ok: false, code: "UNKNOWN" };
  }
}
