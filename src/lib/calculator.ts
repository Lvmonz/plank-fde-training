type Operator = "+" | "-" | "*" | "/" | "%" | "^";

type Token =
  | { type: "number"; value: number }
  | { type: "operator"; value: Operator }
  | { type: "lparen" }
  | { type: "rparen" };

const OPERATORS = new Set<string>(["+", "-", "*", "/", "%", "^"]);

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;

  while (index < input.length) {
    const ch = input[index];

    if (/\s/.test(ch)) {
      index += 1;
      continue;
    }

    if (isDigit(ch) || ch === ".") {
      const start = index;
      let hasDigits = false;

      while (index < input.length && isDigit(input[index])) {
        hasDigits = true;
        index += 1;
      }

      if (index < input.length && input[index] === ".") {
        index += 1;
        while (index < input.length && isDigit(input[index])) {
          hasDigits = true;
          index += 1;
        }
      }

      if (!hasDigits) {
        throw new Error(`Invalid number token at position ${start}`);
      }

      if (
        index < input.length &&
        (input[index] === "e" || input[index] === "E")
      ) {
        index += 1;
        if (
          index < input.length &&
          (input[index] === "+" || input[index] === "-")
        ) {
          index += 1;
        }
        const expStart = index;
        while (index < input.length && isDigit(input[index])) {
          index += 1;
        }
        if (index === expStart) {
          throw new Error(`Invalid exponent in number at position ${start}`);
        }
      }

      if (index < input.length && input[index] === ".") {
        throw new Error(`Unexpected '.' at position ${index}`);
      }

      const raw = input.slice(start, index);
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        throw new Error(`Number out of range: ${raw}`);
      }
      tokens.push({ type: "number", value });
      continue;
    }

    if (OPERATORS.has(ch)) {
      tokens.push({ type: "operator", value: ch as Operator });
      index += 1;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      index += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ type: "rparen" });
      index += 1;
      continue;
    }

    throw new Error(`Unexpected character "${ch}" at position ${index}`);
  }

  return tokens;
}

function assertFinite(value: number, context: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Result is not a finite number (${context})`);
  }
  return Object.is(value, -0) ? 0 : value;
}

class ExpressionParser {
  private readonly tokens: readonly Token[];
  private cursor = 0;

  constructor(tokens: readonly Token[]) {
    this.tokens = tokens;
  }

  parse(): number {
    if (this.tokens.length === 0) {
      throw new Error("Expression cannot be empty");
    }

    const result = this.parseAdditive();

    if (this.cursor < this.tokens.length) {
      throw new Error(
        `Unexpected token "${this.describeToken(this.tokens[this.cursor])}"`,
      );
    }

    return assertFinite(result, "evaluation");
  }

  private peek(): Token | undefined {
    return this.tokens[this.cursor];
  }

  private consume(): Token {
    const token = this.tokens[this.cursor];
    this.cursor += 1;
    return token;
  }

  private describeToken(token: Token): string {
    if (token.type === "number") {
      return String(token.value);
    }
    if (token.type === "operator") {
      return token.value;
    }
    return token.type === "lparen" ? "(" : ")";
  }

  private parseAdditive(): number {
    let left = this.parseMultiplicative();

    while (true) {
      const next = this.peek();
      if (
        next?.type === "operator" &&
        (next.value === "+" || next.value === "-")
      ) {
        this.consume();
        const right = this.parseMultiplicative();
        left = assertFinite(
          next.value === "+" ? left + right : left - right,
          next.value,
        );
      } else {
        break;
      }
    }

    return left;
  }

  private parseMultiplicative(): number {
    let left = this.parseUnary();

    while (true) {
      const next = this.peek();
      if (
        next?.type === "operator" &&
        (next.value === "*" || next.value === "/" || next.value === "%")
      ) {
        this.consume();
        const right = this.parseUnary();
        if (next.value === "*") {
          left = assertFinite(left * right, "*");
        } else if (next.value === "/") {
          if (right === 0) {
            throw new Error("Division by zero");
          }
          left = assertFinite(left / right, "/");
        } else {
          if (right === 0) {
            throw new Error("Modulo by zero");
          }
          left = assertFinite(left % right, "%");
        }
      } else {
        break;
      }
    }

    return left;
  }

  private parseUnary(): number {
    const next = this.peek();
    if (
      next?.type === "operator" &&
      (next.value === "+" || next.value === "-")
    ) {
      this.consume();
      const operand = this.parseUnary();
      return assertFinite(next.value === "-" ? -operand : operand, next.value);
    }

    return this.parsePower();
  }

  private parsePower(): number {
    const base = this.parsePrimary();
    const next = this.peek();

    if (next?.type === "operator" && next.value === "^") {
      this.consume();
      const exponent = this.parseUnary();
      return assertFinite(Math.pow(base, exponent), "^");
    }

    return base;
  }

  private parsePrimary(): number {
    const token = this.peek();
    if (!token) {
      throw new Error("Unexpected end of expression");
    }

    if (token.type === "number") {
      this.consume();
      return token.value;
    }

    if (token.type === "lparen") {
      this.consume();
      const value = this.parseAdditive();
      const closing = this.peek();
      if (closing?.type !== "rparen") {
        throw new Error('Expected closing ")"');
      }
      this.consume();
      return value;
    }

    throw new Error(`Unexpected token "${this.describeToken(token)}"`);
  }
}

export function calculate(expression: string): number {
  const tokens = tokenize(expression);
  const parser = new ExpressionParser(tokens);
  return parser.parse();
}
