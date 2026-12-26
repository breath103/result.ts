import assert from "node:assert/strict";
import { test } from "node:test";

import { Result } from "../src/index.js";

test("success holds the value and no failure", () => {
  const result = Result.success(1);
  assert.equal(result.success, 1);
  assert.equal(result.failure, undefined);
});

test("failure holds the failure and no success", () => {
  const result = Result.failure("not_found");
  assert.equal(result.failure, "not_found");
  assert.equal(result.success, undefined);
});

test("README: parsePort", () => {
  function parsePort(text: string) {
    const port = Number(text);
    if (!Number.isInteger(port)) return Result.failure("not_an_integer");
    if (port < 1 || port > 65535) return Result.failure("out_of_range");
    return Result.success(port);
  }

  const result = parsePort("80800");
  if (result.failure) {
    const failure: "not_an_integer" | "out_of_range" = result.failure;
    assert.equal(failure, "out_of_range");
  } else {
    const port: number = result.success;
    assert.fail(`expected a failure, got ${port}`);
  }
  assert.equal(parsePort("80").success, 80);
});

test("falsy successes are still successes", () => {
  for (const value of [0, "", false, null]) {
    const outcome = Result.success(value).switch(
      () => "success",
      () => "failure"
    );
    assert.equal(outcome, "success");
  }
});

test("mapSuccess changes a success and passes a failure through", () => {
  const parse = (text: string): Result<number, "not_a_number"> =>
    Number.isNaN(Number(text)) ? Result.failure("not_a_number") : Result.success(Number(text));

  assert.equal(parse("21").mapSuccess(n => n * 2).success, 42);
  assert.equal(parse("x").mapSuccess(n => n * 2).failure, "not_a_number");
});

test("mapFailure passes a success through", () => {
  const result = Result.success(1) as Result<number, "a">;
  assert.equal(result.mapFailure(() => "b").success, 1);
});

test("throwFailure without a callback throws the failure itself", () => {
  const error = new Error("boom");
  assert.throws(() => Result.failure(error).throwFailure(), error);
});

test("an undefined success does not compile", () => {
  // @ts-expect-error with nothing to return, use `Result.success(null)`
  Result.success(undefined);
});

test("a status table that misses a failure does not compile", () => {
  const STATUS = { user_not_found: 404, wrong_password: 401 };
  const result = Result.success(1) as Result<number, "user_not_found" | "wrong_password" | "account_locked">;
  // @ts-expect-error STATUS has no "account_locked"
  assert.equal(result.throwFailure(code => new Error(`${STATUS[code]}`)).success, 1);
});
