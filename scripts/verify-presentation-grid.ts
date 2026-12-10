import assert from "node:assert/strict";
import { deleteCol, deleteRow, insertCol, insertRow, moveCol, moveRow, normalize } from "../lib/presentation/grid";

const g = [["A", "B", "C"], ["1", "2", "3"], ["4", "5", "6"]];

assert.deepEqual(normalize([["a"], ["b", "c"]]), [["a", ""], ["b", "c"]], "ragged rows padded");

// rows
assert.deepEqual(insertRow(g, 1), [["A", "B", "C"], ["", "", ""], ["1", "2", "3"], ["4", "5", "6"]], "insert above row 1");
assert.deepEqual(insertRow(g, 3), [...g, ["", "", ""]], "insert at end");
assert.deepEqual(deleteRow(g, 1), [["A", "B", "C"], ["4", "5", "6"]], "delete the chosen row, not the last");
assert.deepEqual(deleteRow([["x"]], 0), [["x"]], "never delete the only row");
assert.deepEqual(moveRow(g, 2, 1), [["A", "B", "C"], ["4", "5", "6"], ["1", "2", "3"]], "move row up");
assert.deepEqual(moveRow(g, 0, -1), g, "move out of range is a no-op");
assert.deepEqual(moveRow(g, 2, 3), g, "move past the end is a no-op");

// columns
assert.deepEqual(insertCol(g, 0), [["", "A", "B", "C"], ["", "1", "2", "3"], ["", "4", "5", "6"]], "insert left of col 0");
assert.deepEqual(insertCol(g, 3), [["A", "B", "C", ""], ["1", "2", "3", ""], ["4", "5", "6", ""]], "insert at end");
assert.deepEqual(deleteCol(g, 1), [["A", "C"], ["1", "3"], ["4", "6"]], "delete the chosen column, not the last");
assert.deepEqual(deleteCol([["x"], ["y"]], 0), [["x"], ["y"]], "never delete the only column");
assert.deepEqual(moveCol(g, 0, 1), [["B", "A", "C"], ["2", "1", "3"], ["5", "4", "6"]], "move column right");
assert.deepEqual(moveCol(g, 2, 3), g, "move past the end is a no-op");

// inputs are never mutated
assert.deepEqual(g, [["A", "B", "C"], ["1", "2", "3"], ["4", "5", "6"]]);
console.log("presentation grid: all assertions passed");
