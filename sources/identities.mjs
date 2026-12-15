// Referências conferidas em dezembro de 2026. A mesma quantidade, por si
// só, NÃO identifica uma variante. Uma mudança no nome ou na embalagem
// desativa automaticamente o vínculo para não herdar a identidade antiga.
import verified from './verified.json' with {type:'json'};
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const index=new Map();
for(const [id,quantity,shops] of verified) {
  for (const [store,[sku,label]] of Object.entries(shops)) {
    const key=store+':'+sku;
    if(index.has(key))throw new Error('Referência duplicada nas equivalências.');
    index.set(key,{id,quantity,label});
  }
}
// Sempre limitar correções manuais pelo SKU e pelo nome observado: não se
// aplicam a um novo produto mesmo se o comerciante reciclar o código.
const labels=new Map([
  ['continente:7285406',['Atum Posta em Azeite Minerva · Bio','Atum Posta em Azeite Virgem Extra Minerva · Bio']],
  ['continente:4871492',['Manteiga com Sal Nova Açores','Manteiga com Sal Nova Açores · Barquete']],
  ['continente:2309527',['Manteiga com Sal Nova Açores','Manteiga com Sal Nova Açores · Bloco']],
  ['continente:2482134',['Manteiga com Sal Primor','Manteiga com Sal Primor · Barquete']],
  ['continente:2211086',['Manteiga com Sal Primor','Manteiga com Sal Primor · Bloco']],
  ['pingo-doce:697102',['Manteiga com Sal','Manteiga com Sal · Barquete']],
  ['auchan:1068739',['Manteiga Nova Açores com Sal','Manteiga Nova Açores com Sal · Barquete']],
  ['auchan:431992',['Manteiga Primor com Sal','Manteiga Primor com Sal · Barquete']],
  ['pingo-doce:399740',['Manteiga com Sal','Manteiga com Sal · Barquete']],
  ['pingo-doce:842905',['Manteiga com Sal','Manteiga com Sal · Bloco']],
  ['pingo-doce:988900',['Leite UHT Magro','Leite UHT Magro Livre sem Lactose']],
  ['pingo-doce:905567',['Água com Gás Pack 4','Água com Gás Tangerina Pack 4']],
  ['lidl:11317329',['Delta Q Pack XL Cápsulas Qharacter','Cápsulas de Café Qharacter Pack XL','Delta Q']],
  ['lidl:11513894',['Gallo Azeite Subtil 3 Litros','Azeite Subtil','Gallo']],
]);
export function mapped(row) {
  const key=row.store+':'+row.sku,rule=index.get(key),label=labels.get(key);
  const out={...row};
  if(label&&row.name===label[0]) {
    out.name=label[1];
    if(label[2])out.brand=label[2];
  }
  if(rule&&rule.quantity===row.quantity&&rule.label===fold(row.brand+' '+row.name)) {
    out.productId=rule.id;
    if(rule.id==='agua-pedras-salgadas-vidro-6x330ml')out.name+=' · Vidro';
    if(rule.id==='agua-pedras-salgadas-pet-6x330ml'&&!/\bpet\b/i.test(out.name))out.name+=' · PET';
  }
  return out;
}
