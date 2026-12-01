import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import NewImprovedWindow from "../src";

// Tell React this is a test environment so act() works without warnings.
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Minimal stand-in for a popup window returned by window.open().
 * Like a real browser window, close() and navigate() fire beforeunload on the popup.
 */
class FakePopup {
  closed = false;
  document = document.implementation.createHTMLDocument("");
  private listeners: { [type: string]: EventListener[] } = {};

  addEventListener(type: string, listener: EventListener) {
    this.listeners[type] = (this.listeners[type] || []).concat(listener);
  }

  removeEventListener(type: string, listener: EventListener) {
    this.listeners[type] = (this.listeners[type] || []).filter(
      (l) => l !== listener
    );
  }

  close() {
    if (!this.closed) {
      this.dispatch("beforeunload");
      this.closed = true;
    }
  }

  // Simulate the popup navigating to another page (e.g. following a redirect).
  navigate() {
    this.dispatch("beforeunload");
  }

  private dispatch(type: string) {
    (this.listeners[type] || []).forEach((l) => l(new Event(type)));
  }
}

describe("NewImprovedWindow", () => {
  let popup: FakePopup;
  let container: HTMLDivElement;
  let root: Root;

  const render = (element: React.ReactElement) =>
    act(() => {
      root.render(element);
    });

  const unmount = () =>
    act(() => {
      root.unmount();
    });

  beforeEach(() => {
    jest.useFakeTimers();
    popup = new FakePopup();
    jest
      .spyOn(window, "open")
      .mockImplementation(() => popup as unknown as Window);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    container.remove();
  });

  it("renders the children into the popup and fires onOpen with the popup", () => {
    const onOpen = jest.fn();
    render(
      <NewImprovedWindow title="Popup" onOpen={onOpen}>
        <p>Hello popup</p>
      </NewImprovedWindow>
    );

    expect(window.open).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(popup);
    expect(popup.document.title).toBe("Popup");
    expect(popup.document.body.textContent).toBe("Hello popup");

    unmount();
  });

  it("fires onUnload once and closes the popup when unmounted", () => {
    const onUnload = jest.fn();
    render(<NewImprovedWindow onUnload={onUnload} />);
    expect(onUnload).not.toHaveBeenCalled();

    unmount();
    jest.runOnlyPendingTimers();

    expect(popup.closed).toBe(true);
    expect(onUnload).toHaveBeenCalledTimes(1);
  });

  it("fires onUnload once when the user closes the popup and the parent then unmounts", () => {
    const onUnload = jest.fn();
    render(<NewImprovedWindow onUnload={onUnload} />);

    // The user closes the popup window
    popup.close();
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(onUnload).toHaveBeenCalledTimes(1);

    // The parent typically reacts to onUnload by unmounting the component
    unmount();
    jest.runOnlyPendingTimers();
    expect(onUnload).toHaveBeenCalledTimes(1);
  });

  it("does not fire onUnload when the popup navigates without closing", () => {
    const onUnload = jest.fn();
    render(<NewImprovedWindow url="/login" onUnload={onUnload} />);

    popup.navigate();
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(onUnload).not.toHaveBeenCalled();

    popup.close();
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(onUnload).toHaveBeenCalledTimes(1);

    unmount();
  });

  it("removes the parent unload listener when unmounted with closeWithParent", () => {
    const addSpy = jest.spyOn(window, "addEventListener");
    const removeSpy = jest.spyOn(window, "removeEventListener");
    render(<NewImprovedWindow closeWithParent={true} />);

    const added = addSpy.mock.calls.filter(([type]) => type === "unload");
    expect(added).toHaveLength(1);

    unmount();

    const removed = removeSpy.mock.calls.filter(([type]) => type === "unload");
    expect(removed).toHaveLength(1);
    expect(removed[0][1]).toBe(added[0][1]);
  });

  it("fires onBlock and renders nothing when the popup is blocked", () => {
    jest.spyOn(window, "open").mockImplementation(() => null);
    const onBlock = jest.fn();
    render(
      <NewImprovedWindow onBlock={onBlock}>
        <p>Hello popup</p>
      </NewImprovedWindow>
    );

    expect(onBlock).toHaveBeenCalledTimes(1);
    expect(container.innerHTML).toBe("");

    unmount();
  });
});
