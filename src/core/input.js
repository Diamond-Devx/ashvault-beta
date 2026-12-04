export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.justPressed = new Set();
    this.mouse = {
      x: 0,
      y: 0,
      down: false,
      justClicked: false,
    };
    this.blocked = false;

    this._onKeyDown = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const code = e.code;
      if (!this.keys.has(code)) {
        this.justPressed.add(code);
      }
      this.keys.add(code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onMouseMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
    };

    this._onMouseDown = (e) => {
      if (e.button !== 0) return;
      if (this.blocked) return;
      if (e.target !== this.canvas) return;
      this.mouse.down = true;
      this.mouse.justClicked = true;
    };

    this._onMouseUp = (e) => {
      if (e.button === 0) {
        this.mouse.down = false;
      }
    };

    this._onBlur = () => {
      this.clearAll();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('blur', this._onBlur);
  }

  clearAll() {
    this.keys.clear();
    this.justPressed.clear();
    this.mouse.down = false;
    this.mouse.justClicked = false;
  }

  isDown(code) {
    return !this.blocked && this.keys.has(code);
  }

  wasPressed(code) {
    return this.justPressed.has(code);
  }

  endFrame() {
    this.justPressed.clear();
    this.mouse.justClicked = false;
  }
}
