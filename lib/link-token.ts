// Some mail viewers escape "_" as "\_" inside links. A token never contains a backslash.
export function linkToken(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value.replace(/\\/g, "") : undefined;
}
