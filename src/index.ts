/** What a `Result` can succeed with: anything but `undefined`. */
export type Defined = NonNullable<unknown> | null;

class ResultClass<T extends Defined, E extends string | object> {
  // `unknown`, narrowed by `Result`'s members: `E | undefined` there would cross a string code with
  // every object failure (`"json_malformed" & { type: … }`).
  constructor(
    readonly success: unknown,
    readonly failure: unknown
  ) {}

  switch<A, B>(onSuccess: (success: T) => A, onFailure: (failure: E) => B): A | B {
    return this.success !== undefined ? onSuccess(this.success as T) : onFailure(this.failure as E);
  }

  mapSuccess<A extends Defined>(onSuccess: (success: T) => A): Result<A, E> {
    return this.switch<Result<A, E>, Result<A, E>>(success => Result.success(onSuccess(success)), Result.failure);
  }

  mapFailure<const B extends string | object>(onFailure: (failure: E) => B): Result<T, B> {
    return this.switch<Result<T, B>, Result<T, B>>(Result.success, failure => Result.failure(onFailure(failure)));
  }

  throwFailure(toError: (failure: E) => unknown = failure => failure): Result<T, never> {
    return this.mapFailure(failure => {
      throw toError(failure);
    });
  }
}

/**
 * A failure is a code (`"tab_not_open"`), or `{ type: "status_not_ok", …data }` when it carries data. Never a plain `string`:
 * `if (result.failure)` would read `""` as a success.
 * A success is never `undefined`: `switch` would read it as a failure. With nothing to return, `Result.success(null)`.
 * `[E] extends [never]`: after `throwFailure`, `success` is `T`, not `T | undefined`.
 */
export type Result<T extends Defined, E extends string | object> =
  | (ResultClass<T, never> & { success: T; failure: undefined })
  | ([E] extends [never] ? never : ResultClass<never, E> & { success: undefined; failure: E });

/**
 * The two sides of the `Result` a function returns, or of the `Promise` of one: `ResultOf<typeof signIn>["failure"]`.
 * Without `R`'s bound, failures drop out of the type when `F` is inferred from a generic method.
 */
export type ResultOf<F extends (...args: never[]) => unknown> = F extends ((
  ...args: never[]
) => infer R extends Promise<Result<Defined, string | object>> | Result<Defined, string | object> | null)
  ? {
      success: Exclude<Extract<Awaited<R>, { failure: unknown }>["success"], undefined>;
      failure: Extract<Extract<Awaited<R>, { failure: unknown }>["failure"], string | object>;
    }
  : never;

export const Result = {
  success: <T extends Defined>(success: T) => new ResultClass<T, never>(success, undefined) as Result<T, never>,
  failure: <const E extends string | object>(failure: E) =>
    new ResultClass<never, E>(undefined, failure) as Result<never, E>,
};
