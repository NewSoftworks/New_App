export default {
  name: 'Dice',
  description: 'Rolls dice and flips coins.',
  version: '1.0',
  permissions: [],
  tools: [
    {
      name: 'roll',
      description: 'Roll one or several dice.',
      params: {
        dice: { type: 'integer', description: 'How many. Default 1.' },
        sides: { type: 'integer', description: 'Sides of each. Default 6.' },
      },
      required: [],
      run({ dice = 1, sides = 6 }) {
        const rolls = Array.from({ length: Math.min(20, dice) }, () => 1 + Math.floor(Math.random() * sides));
        return `Rolled ${rolls.join(', ')}, total ${rolls.reduce((a, b) => a + b, 0)}.`;
      },
    },
    {
      name: 'flip_coin',
      description: 'Flip a coin.',
      params: {},
      run: () => (Math.random() < 0.5 ? 'Heads.' : 'Tails.'),
    },
  ],
};
