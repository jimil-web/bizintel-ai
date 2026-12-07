const dateFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

export const number = new Intl.NumberFormat('en-IN');

export function formatDate(value) {
  return dateFormat.format(new Date(`${value}T00:00:00Z`));
}

export function moneyFormatter(currency) {
  const formatter = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency', currency,
  });

  return (minor) => {
    if (typeof minor === 'number') return formatter.format(minor / 100);
    // Inventory values are non-negative and arrive as strings to preserve large totals.
    const amount = BigInt(minor);
    const fraction = (amount % 100n).toString().padStart(2, '0');
    return formatter.formatToParts(amount / 100n)
      .map((part) => part.type === 'fraction' ? fraction : part.value)
      .join('');
  };
}
