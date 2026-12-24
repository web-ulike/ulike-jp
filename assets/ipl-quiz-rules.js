// Option IDs stay stable when the merchant edits Japanese labels.
window.matchIplQuiz = (answers, rules) => {
  const keys = ['age', 'gender', 'skin', 'hair', 'thickness', 'pregnancy', 'price'];
  if (answers.age === 'v1') return 'minor';
  if (!keys.every((key) => answers[key])) return 'unknown';

  const match = rules.find((rule) => {
    if (!rule.enabled) return false;
    const conditions = keys.filter((key) => rule[key] && rule[key] !== 'any');
    return conditions.length > 0 && conditions.every((key) => answers[key] === rule[key]);
  });
  return match?.target || 'unknown';
};
