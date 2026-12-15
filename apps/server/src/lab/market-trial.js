import { quote } from '../systems/living-markets.js';

// No world reference. Each step represents one user-defined trading period.
export function projectMarket(row, { stock = row.stock, production, demand, price, cost, shipment }) {
  for (const [value, limit] of [
    [stock, row.capacity],
    [production, 100],
    [demand, 100],
    [price, 100000],
    [cost, 100000],
    [shipment, 100],
  ]) {
    if (!Number.isInteger(value) || value < 0 || value > limit)
      throw Error('Use whole amounts within the indicated limits.');
  }
  if (!price) throw Error('Base price must be positive.');
  const steps = [];
  let gold = 0,
    unfilled = 0;
  for (let turn = 1; turn <= 24; turn++) {
    const delivery = turn === 12 ? Math.min(shipment, row.capacity - stock) : 0;
    const made = Math.min(row.capacity - stock - delivery, production);
    stock += delivery + made;
    const unit = price + Math.ceil((price * quote(stock).pricePct) / 100);
    const sold = Math.min(demand, stock);
    const sales = sold * unit,
      expenses = (made + delivery) * cost;
    stock -= sold;
    gold += sales - expenses;
    unfilled += demand - sold;
    steps.push({ turn, delivery, made, sold, stock, unit, sales, expenses, gold });
  }
  return { steps, gold, unfilled };
}
