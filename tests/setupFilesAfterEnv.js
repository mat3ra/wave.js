import "@testing-library/jest-dom";

import { toBeDeepCloseTo, toMatchCloseTo } from "jest-matcher-deep-close-to";

expect.extend({
    toBeDeepCloseTo,
    toMatchCloseTo,
});
