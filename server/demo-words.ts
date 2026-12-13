import { LANG_CODES, type Translations } from '../shared/types.ts'

/** The demo menu in every guest language, in the order Arabic, Urdu, Hindi, French, Spanish. */
const W: Record<string, [name: string[], description?: string[]]> = {
  Starters: [['المقبلات', 'اسٹارٹرز', 'स्टार्टर', 'Entrées', 'Entrantes']],
  Mains: [['الأطباق الرئيسية', 'مین کورس', 'मुख्य व्यंजन', 'Plats', 'Platos principales']],
  Breads: [['الخبز', 'روٹیاں', 'रोटियाँ', 'Pains', 'Panes']],
  Drinks: [['المشروبات', 'مشروبات', 'पेय', 'Boissons', 'Bebidas']],
  Desserts: [['الحلويات', 'میٹھا', 'मिठाइयाँ', 'Desserts', 'Postres']],
  tikka: [['بانير تكا', 'پنیر ٹکہ', 'पनीर टिक्का', 'Paneer tikka', 'Paneer tikka'], ['جبن بانير مشوي مع الفلفل والبصل وصلصة النعناع', 'سینکا ہوا پنیر، شملہ مرچ اور پیاز، پودینے کی چٹنی کے ساتھ', 'भुना पनीर, शिमला मिर्च और प्याज़, पुदीने की चटनी के साथ', 'Paneer grillé, poivrons et oignon, chutney à la menthe', 'Paneer a la brasa, pimientos y cebolla con chutney de menta']],
  chaat: [['تشات بالرمان', 'انار چاٹ', 'अनार चाट', 'Chaat à la grenade', 'Chaat de granada'], ['رقائق مقرمشة وحمص ولبن وتمر هندي', 'خستہ پاپڑی، چنے، دہی اور املی', 'कुरकुरी पापड़ी, छोले, दही और इमली', 'Pâte croustillante, pois chiches, yaourt et tamarin', 'Masa crujiente, garbanzos, yogur y tamarindo']],
  shorba: [['شوربة الطماطم', 'ٹماٹر شوربہ', 'टमाटर शोरबा', 'Shorba de tomate', 'Shorba de tomate'], ['مرق طماطم مشوية بالكمون', 'بھنے ٹماٹر کی یخنی، زیرے کے ساتھ', 'भुने टमाटर का शोरबा, जीरे के साथ', 'Bouillon de tomates rôties au cumin', 'Caldo de tomate asado con comino']],
  makhani: [['بانير مخني', 'پنیر مکھنی', 'पनीर मखनी', 'Paneer makhani', 'Paneer makhani'], ['بانير في صلصة طماطم وزبدة مطهوة على مهل', 'پنیر، ٹماٹر اور مکھن کی ہلکی آنچ پر پکی گریوی میں', 'धीमी आँच पर पकी टमाटर और मक्खन की ग्रेवी में पनीर', 'Paneer dans une sauce tomate et beurre mijotée', 'Paneer en salsa de tomate y mantequilla a fuego lento']],
  dal: [['دال مخني', 'دال مکھنی', 'दाल मखनी', 'Dal makhani', 'Dal makhani'], ['عدس أسود مطهو طوال الليل', 'رات بھر ہلکی آنچ پر پکی کالی دال', 'रात भर पकी काली दाल', 'Lentilles noires mijotées toute la nuit', 'Lentejas negras cocidas toda la noche']],
  biryani: [['برياني حيدر أبادي', 'حیدرآبادی بریانی', 'हैदराबादी बिरयानी', 'Biryani d’Hyderabad', 'Biryani de Hyderabad'], ['أرز بالزعفران ودجاج وبصل مقلي ورايتا', 'زعفرانی چاول، چکن، تلی ہوئی پیاز اور رائتہ', 'केसरिया चावल, चिकन, तला प्याज़ और रायता', 'Riz au safran, poulet, oignons frits et raïta', 'Arroz con azafrán, pollo, cebolla frita y raita']],
  kebab: [['طبق سيخ كباب', 'سیخ کباب پلیٹر', 'सीख कबाब प्लैटर', 'Assiette de seekh kebabs', 'Plato de seekh kebab'], ['كباب لحم غنم مفروم من فرن التندور', 'تندور سے نکلے دنبے کے قیمے کے کباب', 'तंदूर से निकले मेमने के कीमे के कबाब', 'Brochettes d’agneau haché cuites au tandoor', 'Kebabs de cordero picado hechos en el tandoor']],
  naan: [['نان بالثوم', 'گارلک نان', 'लहसुन नान', 'Naan à l’ail', 'Naan de ajo'], ['مخبوز في التندور ومدهون بالزبدة', 'تندور میں پکا، مکھن لگا ہوا', 'तंदूर में पका, मक्खन लगा', 'Cuit au tandoor et badigeonné de beurre', 'Hecho en el tandoor y untado con mantequilla']],
  roti: [['خبز روتي تندوري', 'تندوری روٹی', 'तंदूरी रोटी', 'Roti tandoori', 'Roti tandoori'], ['من القمح الكامل، مقرمش عند الأطراف', 'چکی کے آٹے کی، کناروں سے خستہ', 'गेहूँ के आटे की, किनारों से कुरकुरी', 'Blé complet, croustillant sur les bords', 'De trigo integral, crujiente en los bordes']],
  lassi: [['لاسي المانجو', 'مینگو لسی', 'आम की लस्सी', 'Lassi à la mangue', 'Lassi de mango'], ['كثيف وبارد وليس حلوًا جدًا', 'گاڑھی، ٹھنڈی اور ہلکی میٹھی', 'गाढ़ी, ठंडी और हल्की मीठी', 'Épais, froid et peu sucré', 'Espeso, frío y no muy dulce']],
  chai: [['شاي ماسالا', 'مصالحہ چائے', 'मसाला चाय', 'Chai masala', 'Chai masala'], ['هيل وزنجبيل وقرنفل', 'الائچی، ادرک اور لونگ', 'इलायची, अदरक और लौंग', 'Cardamome, gingembre et clou de girofle', 'Cardamomo, jengibre y clavo']],
  anaar: [['مشروب الرمان المنعش', 'انار کولر', 'अनार कूलर', 'Cooler à la grenade', 'Refresco de granada'], ['رمان وليمون وصودا', 'انار، لیموں اور سوڈا', 'अनार, नींबू और सोडा', 'Grenade, citron vert et soda', 'Granada, lima y soda']],
  jamun: [['غولاب جامون', 'گلاب جامن', 'गुलाब जामुन', 'Gulab jamun', 'Gulab jamun'], ['قطعتان دافئتان في شراب الورد', 'دو عدد، گرم، گلاب کے شیرے میں', 'दो, गुलाब की चाशनी में गरम', 'Deux pièces, tièdes, au sirop de rose', 'Dos piezas tibias en sirope de rosas']],
  kulfi: [['كلفي بالفستق', 'پستہ قلفی', 'पिस्ता कुल्फी', 'Kulfi à la pistache', 'Kulfi de pistacho'], ['حليب مجمد كثيف بالفستق', 'پستے والا گاڑھا جما ہوا دودھ', 'पिस्ते वाला गाढ़ा जमा दूध', 'Lait glacé dense à la pistache', 'Leche helada y densa con pistacho']],
}
export const demoWords = (k: string): Translations => Object.fromEntries(LANG_CODES.map((l, i) => [l, { name: W[k]?.[0][i], description: W[k]?.[1]?.[i] }]))
