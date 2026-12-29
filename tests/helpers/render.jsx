import { Made } from "@mat3ra/made";
import { fireEvent, render } from "@testing-library/react";
import React from "react";

import { ThreeDEditor } from "../../src/components/ThreeDEditor";
import { ELEMENT_PROPERTIES, MATERIAL_CONFIG } from "../enums";
import { createElement } from "../utils";

/**
 * Renders into a div with the fixed size of ELEMENT_PROPERTIES (jsdom does no layout), attached to
 * the document so document-level key listeners and MUI portals (menus, dialogs) share it.
 * @param {React.ReactElement} element
 * @returns {import("@testing-library/react").RenderResult}
 */
export function renderInSizedContainer(element) {
    const container = document.body.appendChild(createElement("div", ELEMENT_PROPERTIES));
    return render(element, { container });
}

/**
 * Renders an editable ThreeDEditor on the fixture material. `editorRef.current` is the editor
 * instance: the ref API a host holds (undo, redo, canUndo, canRedo), and the callbacks its wave
 * calls (handleStructureModified, handleSelectionChanged), for edits no DOM event can drive.
 * @param {object} [props] - overrides of the default props
 */
export function renderThreeDEditor(props = {}) {
    const editorRef = React.createRef();
    const result = renderInSizedContainer(
        <ThreeDEditor
            ref={editorRef}
            material={new Made.Material(MATERIAL_CONFIG)}
            editable
            // eslint-disable-next-line react/jsx-props-no-spreading
            {...props}
        />,
    );
    return { ...result, editorRef };
}

/**
 * Clicks a toolbar button, found by the `data-name` its SquareIconButton forwards to the DOM.
 * @param {string} name - e.g. "Interactive", "View", "3DEdit"
 */
export function clickToolbarButton(name) {
    fireEvent.click(document.querySelector(`button[data-name="${name}"]`));
}
