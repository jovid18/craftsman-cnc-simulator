import '@testing-library/jest-dom/vitest';

// jsdom에는 그리기와 크기 감지, 대화 상자가 없다. 화면 크기가 0이라 그림은 그리지 않는다
if (typeof HTMLCanvasElement !== 'undefined') HTMLCanvasElement.prototype.getContext = () => null;
if (typeof HTMLDialogElement !== 'undefined')
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
