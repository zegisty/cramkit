/* Sample course material bundled with CramKit so anyone can try it in one click.
 * Both samples are original short study notes written for this demo.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CramKitSamples = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CALCULUS = [
    'Limits and Continuity',
    '',
    'A limit describes the value a function approaches as the input approaches some number. We write lim x→a f(x) = L to mean that f(x) can be made as close as we like to L by taking x close enough to a, without x ever equalling a.',
    '',
    'The epsilon-delta definition of a limit makes this idea precise. The epsilon-delta definition states that lim x→a f(x) = L if for every ε > 0 there exists a δ > 0 such that |f(x) − L| < ε whenever 0 < |x − a| < δ. In this definition, epsilon is the allowed error in the output, and delta is how close the input must stay to a.',
    '',
    'A function is continuous at a point a if three conditions hold: f(a) is defined, lim x→a f(x) exists, and lim x→a f(x) = f(a). Continuity means the graph has no jump, hole, or break at that point.',
    '',
    'The Intermediate Value Theorem says that if f is continuous on the closed interval [a, b], then for every value N between f(a) and f(b) there is some c in (a, b) with f(c) = N. The Intermediate Value Theorem is often used to prove that an equation has a solution.',
    '',
    'A one-sided limit looks at the approach from only one direction. The left-hand limit is written lim x→a− f(x), and the right-hand limit is written lim x→a+ f(x). The two-sided limit exists exactly when both one-sided limits exist and are equal.',
    '',
    'A removable discontinuity is a hole in the graph that can be filled by redefining a single point. A jump discontinuity is a sudden break where the left-hand and right-hand limits differ. An infinite discontinuity occurs when the function grows without bound near the point, for example f(x) = 1/x near x = 0.',
    '',
    'To evaluate a limit, first try direct substitution. If that gives 0/0, factor and cancel, rationalise, or use a known special limit such as lim x→0 sin(x)/x = 1. The Squeeze Theorem says that if g(x) ≤ f(x) ≤ h(x) near a and both g and h have limit L at a, then f also has limit L at a.'
  ].join('\n');

  var BIOLOGY = [
    'Photosynthesis',
    '',
    'Photosynthesis is the process by which green plants, algae, and some bacteria convert light energy into chemical energy stored in sugars. Photosynthesis takes place mainly in the leaves, inside organelles called chloroplasts.',
    '',
    'Chlorophyll is the green pigment in chloroplasts that absorbs light, mostly in the blue and red parts of the spectrum. Chlorophyll reflects green light, which is why plants look green.',
    '',
    'The overall equation for photosynthesis is 6CO2 + 6H2O → C6H12O6 + 6O2. Carbon dioxide enters through tiny pores called stomata, and water is absorbed by the roots and carried up through the xylem.',
    '',
    'Photosynthesis has two stages. The light-dependent reactions take place on the thylakoid membranes and use light energy to split water, releasing oxygen and producing ATP and NADPH. The Calvin cycle takes place in the stroma and uses ATP and NADPH to fix carbon dioxide into sugar.',
    '',
    'ATP is the main energy currency of the cell. ATP stores energy in its phosphate bonds and releases it when a phosphate group is removed. NADPH is an electron carrier that delivers high-energy electrons to the Calvin cycle.',
    '',
    'A stoma is a pore on the underside of a leaf that opens to let carbon dioxide in and closes to reduce water loss. Guard cells control the opening and closing of each stoma.',
    '',
    'The rate of photosynthesis depends on light intensity, carbon dioxide concentration, and temperature. At low light, light is the limiting factor. At high light, carbon dioxide or temperature usually limits the rate.'
  ].join('\n');

  return [
    { id: 'calculus', title: 'Calculus — Limits & Continuity (MATA31 style)', text: CALCULUS },
    { id: 'biology', title: 'Biology — Photosynthesis', text: BIOLOGY }
  ];
});
