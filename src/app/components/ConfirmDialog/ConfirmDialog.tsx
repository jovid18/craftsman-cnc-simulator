import { useCallback, useEffect, useRef, useState } from 'react';

interface Question {
  message: string;
  ok: string;
  answer: (yes: boolean) => void;
}

// 묻는 창을 띄우고 답을 기다린다
export function useConfirm() {
  const [question, setQuestion] = useState<Question | null>(null);

  const ask = useCallback(
    (message: string, ok: string) =>
      new Promise<boolean>((resolve) => {
        setQuestion({
          message,
          ok,
          answer: (yes) => {
            setQuestion(null);
            resolve(yes);
          },
        });
      }),
    [],
  );
  return { ask, dialog: question && <ConfirmDialog {...question} /> };
}

export function ConfirmDialog({ message, ok, answer }: Question) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog ref={ref} className="modal confirm" onCancel={() => answer(false)}>
      <p>{message}</p>
      <div className="mbtn">
        <button type="button" onClick={() => answer(false)}>
          취소
        </button>
        <button type="button" className="primary" onClick={() => answer(true)}>
          {ok}
        </button>
      </div>
    </dialog>
  );
}
