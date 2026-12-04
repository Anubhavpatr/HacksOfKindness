export function TransferTime({ value }: { value: string }) {
  return <time dateTime={value}>{new Intl.DateTimeFormat("en-AU", {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  }).format(new Date(value))} UTC</time>;
}
