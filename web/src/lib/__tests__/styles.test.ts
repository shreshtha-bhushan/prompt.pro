import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { transform } from "lightningcss";

/** The release build drops a block's own lines without a word when something in it is not allowed there, such as @keyframes. */
describe("the style sheets can be read by the release build", () => {
  for (const file of ["../../ui/tokens.css", "../../ui/ui.css", "../../components/workspace/workspace.css"]) {
    it(file.split("/").at(-1)!, () => {
      const code = readFileSync(new URL(file, import.meta.url));
      const { warnings } = transform({ filename: file, code, minify: true });
      assert.deepEqual(warnings.map((w) => w.message), []);
    });
  }
});
