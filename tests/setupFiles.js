import "jest-canvas-mock";

import GL from "gl";
import * as THREE from "three";
import { deserialize, serialize } from "v8";

import { Wave } from "../src/wave";
import { ELEMENT_PROPERTIES } from "./enums";
import { createElement, HEIGHT, WIDTH } from "./utils";

// jsdom does not provide structuredClone; @mat3ra/code deepClone requires it.
if (typeof global.structuredClone !== "function") {
    global.structuredClone = (value) => deserialize(serialize(value));
}

/**
 * mock WebGLRenderer by headless GL.
 */
Wave.prototype.getWebGLRenderer = (config) => {
    const context = GL(WIDTH, HEIGHT, { preserveDrawingBuffer: true });
    // create a canvas element with mocked width/height otherwise the default with 0 width is used.
    const canvas = createElement("canvas", ELEMENT_PROPERTIES);
    return new THREE.WebGLRenderer({
        ...config,
        context,
        canvas,
    });
};

window.setImmediate = window.setTimeout;
window.clearImmediate = window.clearTimeout;

/**
 * jsdom does not implement ResizeObserver (a real browser API); every real browser Wave.js
 * targets has it, so this is a test-environment polyfill, not a production fallback.
 */
class ResizeObserverMock {
    // eslint-disable-next-line class-methods-use-this
    observe() {}

    // eslint-disable-next-line class-methods-use-this
    unobserve() {}

    // eslint-disable-next-line class-methods-use-this
    disconnect() {}
}
window.ResizeObserver = ResizeObserverMock;
global.ResizeObserver = ResizeObserverMock;

/**
 * jsdom defines `window.ontouchstart`, so `hasTouchSupport()` would report every test run as a touch
 * device. Pin a desktop baseline; tests of touch behaviour set `maxTouchPoints` themselves.
 */
Object.defineProperty(navigator, "maxTouchPoints", { value: 0, configurable: true });
