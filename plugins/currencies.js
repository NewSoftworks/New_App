export default {
  name: 'Currencies',
  description: "Converts money with today's rates.",
  version: '1.0',
  permissions: ['web'],
  tools: [
    {
      name: 'convert',
      description: 'Convert an amount of money from one currency to another.',
      params: {
        amount: { type: 'number', description: 'How much.' },
        from: { type: 'string', description: 'Three letters, like EUR.' },
        to: { type: 'string', description: 'Three letters, like USD.' },
      },
      async run({ amount, from, to }, app) {
        const { status, body } = await app.fetch(`https://api.frankfurter.dev/v1/latest?amount=${amount}&base=${from}&symbols=${to}`);
        if (status !== 200) return `The rates are not available for ${from} and ${to}.`;
        return `${amount} ${from} is ${JSON.parse(body).rates[to]} ${to}.`;
      },
    },
  ],
};
