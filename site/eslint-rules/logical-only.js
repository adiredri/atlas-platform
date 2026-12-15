/*
  Bans physical-direction Tailwind classes. The site is right-to-left from the foundation, so every
  class must use logical properties: ms-/me- (not ml-/mr-), ps-/pe- (not pl-/pr-), start-/end-
  (not left-/right-), text-start/text-end, border-s/border-e, rounded-s/rounded-e.
  Same rule as the MyBiz design system.
*/

const SUFFIX = '-';
const OFFSET = '(?:\\d|px|auto|full|\\[|\\(|1/|2/|3/|4/)';
const PHYSICAL = new RegExp(
  '^(?:[\\w\\[\\]()&>*=:.-]+:)*!?-?(?:' +
    [
      `m[lr]${SUFFIX}`,
      `p[lr]${SUFFIX}`,
      `scroll-m[lr]${SUFFIX}`,
      `scroll-p[lr]${SUFFIX}`,
      `left-${OFFSET}`,
      `right-${OFFSET}`,
      'border-[lr](?:-|$)',
      'rounded-(?:l|r|tl|tr|bl|br)(?:-|$)',
      'text-(?:left|right)$',
      'float-(?:left|right)$',
      'clear-(?:left|right)$',
      `inset-[lr]-${OFFSET}`,
      `divide-[lr]${SUFFIX}`,
    ].join('|') +
    ')',
);
const ARBITRARY_PHYSICAL = /\[(?:margin|padding|border)-(?:left|right)[:\]]|\[(?:left|right):|\[text-align:(?:left|right)\]/;

function check(context, node, text) {
  for (const token of text.split(/\s+/)) {
    if (!token) continue;
    if (PHYSICAL.test(token) || ARBITRARY_PHYSICAL.test(token)) {
      context.report({
        node,
        message: `Physical direction class "${token}" is not allowed. Use the logical form (ms-/me-, ps-/pe-, start-/end-, text-start/text-end, border-s/border-e, rounded-s/rounded-e).`,
      });
    }
  }
}

export default {
  meta: { type: 'problem', schema: [] },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(context, node, node.value);
      },
      TemplateElement(node) {
        check(context, node, node.value.cooked ?? node.value.raw);
      },
    };
  },
};
