export const problemTitle = "First occurrence in a sorted array";
export const revisionId = "r7_01jpcw4hz8sq1p6tkf23e9gq2d4rv7mna86c1xl501jen48kwhvzc7a1f4k3r0tb";
export const sampleCode = `// Find the first index of target in sorted values.
function firstOccurrence(values, target) {
  let left = 0;
  let right = values.length;

  while (left < right) {
    const mid = left + Math.floor((right - left) / 2);

    if (values[mid] < target) {
      left = mid + 1;
    } else {
      right = mid;
    }
  }

  if (left === values.length || values[left] !== target) {
    return -1;
  }

  return left;
}

const input = require("node:fs").readFileSync(0, "utf8");
const { values, target } = JSON.parse(input);
console.log(firstOccurrence(values, target));`;

export const longOutput = "0123456789abcdef".repeat(4096);
export const longProblem = [
  "Given an array of integers sorted in nondecreasing order, return the zero-based index of the first occurrence of the target. If the target does not appear, return −1.",
  "Values may repeat. When several positions match, return the smallest index. An empty array has no matching position.",
  "Read one JSON object from standard input with the keys values and target. Write one JSON integer to standard output.",
  "The array holds up to 100,000 elements. Aim for logarithmic search time and constant extra space, excluding the input array.",
];
