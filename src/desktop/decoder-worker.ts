import { operation } from "./engine-data";
import { launchContainer } from "./windows-container";
import { z } from "zod";
import { decoder } from "./decoder";
import { confineDecoder } from "./decoder-policy";
import { maxPacket, packets } from "./decoder-wire";

try {
  const mode = z.enum(["text", "chat"]).parse(process.argv.at(-1));
  if (process.platform === "win32" && process.argv[2] !== "--contained")
    launchContainer(process.argv[2], mode);
  const parser = await decoder(mode === "text", new AbortController().signal);
  const input = Bun.stdin.stream();
  const output = Bun.stdout.writer();
  confineDecoder();
  output.write('"ready"\n');
  await output.flush();
  for await (const value of packets(input)) {
    const request = operation.parse(value);
    const result = await (request.op === "discover"
      ? parser.discover(request.json)
      : request.op === "prepare"
        ? parser.prepare(request.messages)
        : parser.decode(request.lines));
    const packet = JSON.stringify(result) + "\n";
    if (Buffer.byteLength(packet) > maxPacket) throw Error();
    output.write(packet);
    await output.flush();
  }
} catch {
  process.exit(1);
}
