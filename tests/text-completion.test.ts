import { expect, test } from "bun:test";
import { adapters } from "../src/desktop/engine";
import { configureTestEngines } from "./test-engines";
import { chat } from "../src/shared/protocol";

const job = chat.parse({
  model: "ollama/org/story",
  max_tokens: 120,
  temperature: 0.75,
  messages: [
    { role: "system", content: "Tell a story." },
    { role: "user", content: "Begin." },
    { role: "assistant", content: "Once" },
    { role: "user", content: "Continue." },
  ],
});
function stream(text: string[]) {
  return new Response(
    text
      .map(
        (value, index) =>
          "data: " +
          JSON.stringify({
            choices: [
              {
                text: value,
                finish_reason: index === text.length - 1 ? "stop" : null,
              },
            ],
          }) +
          "\n\n",
      )
      .join("") + "data: [DONE]\n\n",
  );
}
test("text mode formats one ordered transcript, keeps generation options and stops across chunks", async () => {
  const engine = await configureTestEngines(
    adapters(async (url, init) => {
      expect(new URL(String(url)).pathname).toBe("/v1/completions");
      const body = JSON.parse(String(init.body));
      expect(body).toMatchObject({
        prompt:
          "System: Tell a story.\nUser: Begin.\nAssistant: Once\nUser: Continue.\nAssistant:",
        model: "org/story",
        temperature: 0.75,
        max_tokens: 120,
        stream: true,
      });
      expect(body.messages).toBeUndefined();
      expect(body.stop).toContain("\nUser:");
      return stream(["Hello", " world\nUs", "er: no"]);
    }),
  );
  let out = "";
  await engine.generate(
    job,
    new AbortController().signal,
    async (s) => {
      out += s;
    },
    64,
    "text",
  );
  expect(out).toBe("Hello world");
});
test("text mode rejects chat responses, never retries another endpoint", async () => {
  let calls = 0;
  const engine = await configureTestEngines(
    adapters(async () => {
      calls++;
      return new Response(
        'data: {"choices":[{"delta":{"content":"wrong"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      );
    }),
  );
  await expect(
    engine.generate(
      job,
      new AbortController().signal,
      async () => {},
      64,
      "text",
    ),
  ).rejects.toThrow();
  expect(calls).toBe(1);
});

test("missing Text endpoint identifies status and mode without disclosing the body", async () => {
  const engine = await configureTestEngines(
    adapters(async () => new Response("private text", { status: 404 })),
  );
  await expect(
    engine.generate(
      job,
      new AbortController().signal,
      async () => {},
      64,
      "text",
    ),
  ).rejects.toMatchObject({
    message:
      "Text returned HTTP 404 at /v1/completions. Check the port, model and completion mode in Cue.",
  });
});
