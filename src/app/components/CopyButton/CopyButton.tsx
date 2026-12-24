import { useEffect, useState } from 'react';

const LABEL_MS = 1200;

export function CopyButton({
  getText,
  label = '복사',
  className,
}: {
  /** 복사할 글. 복사할 수 없으면 null */
  getText: () => string | null;
  label?: string;
  className?: string;
}) {
  const [result, setResult] = useState('');

  useEffect(() => {
    if (!result) return;
    const id = setTimeout(() => setResult(''), LABEL_MS);
    return () => clearTimeout(id);
  }, [result]);

  const copy = async () => {
    const text = getText();
    if (text == null) return;
    try {
      await navigator.clipboard.writeText(text);
      setResult('복사됨 ✓');
    } catch {
      setResult('복사하지 못했습니다');
    }
  };
  return (
    <button type="button" className={className} onClick={copy}>
      {result || label}
    </button>
  );
}
