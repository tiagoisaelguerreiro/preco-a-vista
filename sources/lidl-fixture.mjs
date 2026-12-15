// Constrói apenas dados sintéticos para ensaios, sem consultas nem preços reais.
export function withRegions(table) {
  const t=structuredClone(table);
  const push=value=>t.push(value)-1;
  const item=t[0],price=t[item.price];
  price.currencyCode=push('EUR');
  const currentPrice=push({...price,startDate:push('2026-01-01T00:00:00Z'),endDate:push('2026-12-31T23:59:59Z')});
  const regionPriceId=push('regular'),status=push('ONLINE');
  item.regionsV2=push(Object.fromEntries(['91','92','93','94','901','902'].map(r=>[r,push({regionPriceId,status})])));
  item.regionsPrices=push({regular:push({currentPrice})});
  return t;
}
