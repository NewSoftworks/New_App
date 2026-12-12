export const string = (description) => ({ type: 'string', description });
export const integer = (description) => ({ type: 'integer', description });
export const choice = (values, description) => ({ type: 'string', enum: values, ...(description && { description }) });

export const preview = (text = '') => (text.length > 600 ? `${text.slice(0, 600)}…` : text);
