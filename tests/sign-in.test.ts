import assert from "node:assert/strict";
import { test } from "node:test";

import { Result, type ResultOf } from "../src/index.js";

// The README's sign-in example. `@ts-expect-error` fails the typecheck if the line below it ever compiles.

type Session = { userId: string };

function signIn(email: string, password: string) {
  if (email !== "kurt@example.com") return Result.failure({ code: "user_not_found" });
  if (password !== "hunter2") return Result.failure({ code: "wrong_password", attemptsLeft: 2 });
  const session: Session = { userId: "u1" };
  return Result.success(session);
}

type SignInFailure = { code: "user_not_found" } | { code: "wrong_password"; attemptsLeft: number };
const annotated = (email: string, password: string): Result<Session, SignInFailure> => signIn(email, password);

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

test("the inferred return type carries every failure", () => {
  const result = signIn("kurt@example.com", "nope");
  if (result.failure) {
    const code: "user_not_found" | "wrong_password" = result.failure.code;
    assert.equal(code, "wrong_password");
  } else {
    assert.fail("expected a failure");
  }
});

test("mapFailure on an annotated result", () => {
  const message = annotated("kurt@example.com", "nope").mapFailure(failure => {
    switch (failure.code) {
      case "user_not_found":
        return "No account";
      case "wrong_password":
        return `${failure.attemptsLeft} attempts left`;
    }
  });
  assert.equal(message.failure, "2 attempts left");
});

test("mapFailure on an inferred result", () => {
  const message = signIn("kurt@example.com", "nope").mapFailure(failure => {
    switch (failure.code) {
      case "user_not_found":
        return "No account";
      case "wrong_password":
        return `${failure.attemptsLeft} attempts left`;
    }
  });
  assert.equal(message.failure, "2 attempts left");
});

test("mapFailure rejects an unhandled failure", () => {
  // @ts-expect-error "wrong_password" is not handled, so the callback can return undefined
  annotated("a", "b").mapFailure(failure => {
    switch (failure.code) {
      case "user_not_found":
        return "No account";
    }
  });
});

test("ResultOf reads both sides of a function's result, sync or async", () => {
  const signInLater = async (email: string, password: string) => signIn(email, password);

  const session: ResultOf<typeof signIn>["success"] = { userId: "u1" };
  const code: ResultOf<typeof signInLater>["failure"]["code"] = "wrong_password";
  // @ts-expect-error signIn has no such failure
  const unknown: ResultOf<typeof signIn>["failure"]["code"] = "account_locked";
  assert.deepEqual([session.userId, code, unknown], ["u1", "wrong_password", "account_locked"]);
});

test("mapFailure keeps literal codes", () => {
  const mapped = signIn("x", "y").mapFailure(({ code }) => ({ type: "sign_in_failed", code }));
  const type: "sign_in_failed" | undefined = mapped.failure?.type;
  assert.equal(type, "sign_in_failed");
});

test("switch", () => {
  const text: string = annotated("kurt@example.com", "hunter2").switch(
    session => `Hi ${session.userId}`,
    failure => failure.code
  );
  assert.equal(text, "Hi u1");
});

test("throwFailure leaves only the success", () => {
  const session: Session = signIn("kurt@example.com", "hunter2").throwFailure(
    failure => new HttpError(401, failure.code)
  ).success;
  assert.deepEqual(session, { userId: "u1" });
  assert.throws(() => signIn("x", "y").throwFailure(failure => new HttpError(401, failure.code)), {
    status: 401,
    message: "user_not_found",
  });
});
