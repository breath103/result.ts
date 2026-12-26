# result.ts

A `Result` type for TypeScript, similar to the one in Swift. A function returns either a success or a failure, and its return type lists every failure it can return.

```sh
npm install @kurtlee/result.ts
```

```ts
import { Result } from "@kurtlee/result.ts";

function parsePort(text: string) {
  const port = Number(text);
  if (!Number.isInteger(port)) return Result.failure("not_an_integer");
  if (port < 1 || port > 65535) return Result.failure("out_of_range");
  return Result.success(port);
}

const result = parsePort("80800");
if (result.failure) {
  console.log(result.failure); // "not_an_integer" | "out_of_range"
} else {
  console.log(result.success); // number
}
```

## Why

Error handling built on `throw` is hard to maintain in a big production system. One of the main reasons is that it does not distinguish an **exception** from a **failure**.

| | Exception | Failure |
|---|---|---|
| What it is | Something you did not expect to happen | Something you don't want to happen, but know will |
| Examples | A broken invariant, a bug, the database being gone | A wrong password, a taken email, an expired invitation |
| What you can do | Not much: log it, return a 500, fix the code | Handle it: show a message, ask again, try another way |
| How to express it | `throw` | `return Result.failure(...)` |

When both travel through `throw`, every `catch` receives a mix of the two and can't tell which one it has. So people write defensive code: "this failed, we don't know why, leave a log and move on."

With `Result`, failures are returned and typed, and `throw` is left for exceptions.

## Before and after

### With `throw`

```ts
class UserNotFoundError extends Error {}
class WrongPasswordError extends Error {
  constructor(readonly attemptsLeft: number) {
    super("Wrong password");
  }
}

// The signature says nothing about failing.
async function signIn(email: string, password: string): Promise<Session> {
  const user = await users.findByEmail(email);
  if (!user) throw new UserNotFoundError();
  if (!(await user.verify(password))) throw new WrongPasswordError(user.attemptsLeft);
  return sessions.create(user);
}

try {
  const session = await signIn(email, password);
  return `Welcome back, ${session.name}`;
} catch (error) {
  // `error` is `unknown`. Read the source of signIn, and of everything it calls, to know what to check.
  if (error instanceof UserNotFoundError) {
    return "No account with that email";
  } else if (error instanceof WrongPasswordError) {
    return `Wrong password, ${error.attemptsLeft} attempts left`;
  } else {
    throw error;
  }
}
```

There are two problems here:

- **You write the `instanceof` chain by hand**, at every place that handles the error.
- **None of it is type-checked.** Nothing tells you what `signIn` can throw, or that your list is complete.

Now someone adds a third failure:

```ts
if (user.locked) throw new AccountLockedError();
```

Every caller still compiles. None of them handles it. You find out in production, when a locked account becomes a 500.

### With `Result`

```ts
import { Result } from "@kurtlee/result.ts";

// The return type is inferred, with every failure in it.
async function signIn(email: string, password: string) {
  const user = await users.findByEmail(email);
  if (!user) return Result.failure({ code: "user_not_found" });
  if (!(await user.verify(password))) {
    return Result.failure({ code: "wrong_password", attemptsLeft: user.attemptsLeft });
  }
  return Result.success(await sessions.create(user));
}

const result = await signIn(email, password);

const greeting = result
  .mapSuccess(session => `Welcome back, ${session.name}`)
  .mapFailure(failure => {
    switch (failure.code) {
      case "user_not_found":
        return "No account with that email";
      case "wrong_password":
        return `Wrong password, ${failure.attemptsLeft} attempts left`;
    }
  });
```

`failure` is typed here, including `attemptsLeft`. Now add the third failure:

```ts
if (user.locked) return Result.failure({ code: "account_locked" });
```

`mapFailure` **stops compiling** until you handle `"account_locked"`, because its callback could now return `undefined`. The compiler gives you the list of places to update.

## Usage

### Create

```ts
Result.success(user);
Result.success(null); // worked, with nothing to return

Result.failure("email_taken"); // a code
Result.failure({ code: "wrong_password", attemptsLeft: 2 }); // a code with data
```

Failure literals keep their exact type: `"email_taken"`, not `string`.

### Check

`success` and `failure` narrow each other, so an early return is enough:

```ts
const result = await signIn(email, password);
if (result.failure) return showError(result.failure.code);

result.success; // Session
```

### Transform

```ts
result.mapSuccess(session => session.userId); // failures pass through
result.mapFailure(failure => failure.code); // successes pass through
```

### Finish

Handle both sides and get a plain value:

```ts
const status = result.switch(
  session => `Signed in as ${session.name}`,
  failure => `Failed: ${failure.code}`
);
```

### Name the types

`ResultOf` reads the success and failure types from a function, so you don't have to write the union by hand:

```ts
import type { ResultOf } from "@kurtlee/result.ts";

type SignInFailure = ResultOf<typeof signIn>["failure"];

function message(failure: SignInFailure): string {
  switch (failure.code) {
    case "user_not_found":
      return "No account with that email";
    case "wrong_password":
      return `Wrong password, ${failure.attemptsLeft} attempts left`;
  }
}
```

### Throw at the edge

Some callers have to throw, such as an HTTP route whose framework turns errors into responses. `throwFailure` converts the failure there, and what remains is only the success:

```ts
const STATUS = { user_not_found: 404, wrong_password: 401 };

const session = result.throwFailure(({ code }) => new HttpError(STATUS[code], code)).success;
//    ^? Session, not Session | undefined
```

This is checked too: with `strict` on, a new failure code that is missing from `STATUS` is a compile error.

If a failure really is impossible for this caller, `throwFailure` says so, and turns it into an exception:

```ts
const user = findUser(currentUserId).throwFailure(code => new Error(`signed-in user: ${code}`)).success;
```

## API

| | |
|---|---|
| `Result<T, E>` | The type: a success `T` or a failure `E` |
| `ResultOf<F>` | The `success` and `failure` types of the function `F` |
| `Defined` | What a success can be: anything but `undefined` |
| `Result.success(value)` | Creates a success |
| `Result.failure(failure)` | Creates a failure |
| `.success` | The value, or `undefined` for a failure |
| `.failure` | The failure, or `undefined` for a success |
| `.mapSuccess(fn)` | Replaces the success value |
| `.mapFailure(fn)` | Replaces the failure |
| `.switch(onSuccess, onFailure)` | Runs one of the two and returns what it returns |
| `.throwFailure(toError?)` | Throws a failure, or returns a `Result` that can only be a success |

Three rules to know:

- **A failure is a string code or an object.** Don't use an empty string as a code: `if (result.failure)` would read it as a success.
- **A success is never `undefined`.** The compiler rejects it. Use `null` when there is nothing to return.
- **`Result` does not catch.** An error thrown inside your function, or inside a `mapSuccess` callback, is an exception and keeps going up.

## Requirements

TypeScript 5 or later with `strict` on. The package is ESM only and runs anywhere ES2022 does: Node, browsers, workers.

## Contributing

```sh
npm install
npm run check # typecheck, test, build
```

To release, raise `version` in `package.json` in your pull request. Merging to `main` publishes a version that npm does not have yet, then tags it and creates the GitHub release. A merge that leaves the version alone publishes nothing.

## License

MIT
