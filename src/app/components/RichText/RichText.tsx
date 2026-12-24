// `백틱` 안은 코드 모양으로 보여 준다
export function RichText({ text }: { text: string }) {
  return text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));
}
