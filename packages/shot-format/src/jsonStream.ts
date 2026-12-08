/**
 * Splits a TCP byte stream into top-level JSON objects.
 *
 * Open Connect does not define framing: connectors write JSON objects back to
 * back, sometimes with newlines, sometimes split across TCP packets, and
 * sometimes several in one packet. This splitter tracks brace depth (ignoring
 * braces inside strings) and yields each complete object's text.
 */
export class JsonObjectSplitter {
  private buffer = '';
  private depth = 0;
  private inString = false;
  private escaped = false;
  private start = -1;
  private scanned = 0;

  constructor(private readonly maxObjectChars = 64 * 1024) {}

  /** Adds a chunk and returns any objects it completed. Throws if one object grows too large. */
  push(chunk: string): string[] {
    this.buffer += chunk;
    const out: string[] = [];
    for (let i = this.scanned; i < this.buffer.length; i++) {
      const ch = this.buffer[i];
      if (this.depth === 0) {
        // Outside an object: skip whitespace, newlines and any stray bytes.
        if (ch === '{') {
          this.depth = 1;
          this.start = i;
        }
        continue;
      }
      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (ch === '\\') this.escaped = true;
        else if (ch === '"') this.inString = false;
        continue;
      }
      if (ch === '"') this.inString = true;
      else if (ch === '{') this.depth++;
      else if (ch === '}') {
        this.depth--;
        if (this.depth === 0) {
          out.push(this.buffer.slice(this.start, i + 1));
          this.start = -1;
        }
      }
    }

    // Drop everything already emitted or skipped.
    if (this.depth === 0) {
      this.buffer = '';
      this.scanned = 0;
    } else {
      this.buffer = this.buffer.slice(this.start);
      this.scanned = this.buffer.length;
      this.start = 0;
      if (this.buffer.length > this.maxObjectChars) {
        this.reset();
        throw new Error(`JSON object exceeds ${this.maxObjectChars} characters`);
      }
    }
    return out;
  }

  reset(): void {
    this.buffer = '';
    this.depth = 0;
    this.inString = false;
    this.escaped = false;
    this.start = -1;
    this.scanned = 0;
  }
}
