// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Everyday words for the foods of the table (./find.ts). The table is the USDA's and speaks American English; people
 * write "chips", "Brötchen" or "гречка".
 *
 * A new word: where the table has the food under another name, one pair in WORDS (or a beginning in STEMS for the
 * Cyrillic languages). Where a plain word should give one certain food first ("egg" is a boiled egg, not a creamed
 * one), a line in FIRST with the table's exact name; test/food.test.ts checks that every such name exists.
 */

/** What is typed, and the food of the table that comes first for it. */
export const FIRST: [string, string][] = [
  ['egg', 'Egg, whole, boiled or poached'], ['fried egg', 'Egg, whole, fried'], ['scrambled egg', 'Egg omelet or scrambled egg'], ['omelet', 'Egg omelet or scrambled egg'],
  ['rice', 'Rice, white, cooked'], ['spaghetti', 'Pasta, cooked'], ['pasta bolognese', 'Pasta with tomato-based sauce and meat, restaurant'], ['pasta carbonara', 'Pasta with cream sauce and meat, restaurant'], ['pasta', 'Pasta, cooked'], ['noodle', 'Noodles, cooked'], ['buckwheat', 'Buckwheat groats'], ['oatmeal', 'Oatmeal'],
  ['bread', 'Bread'], ['white bread', 'Bread, white'], ['rye bread', 'Bread, rye'], ['toast', 'Bread, white, toasted'], ['roll', 'Roll, white, soft'],
  ['chicken', 'Chicken, baked, broiled, or roasted'], ['pork', 'Pork'], ['beef', 'Beef, steak'], ['fish', 'Fish'], ['salmon', 'Fish, salmon, baked or broiled'], ['tuna', 'Fish, tuna, canned'], ['cod', 'Fish, cod, baked or broiled'], ['herring', 'Fish, herring'],
  ['sausage', 'Sausage'], ['ham', 'Ham'], ['bacon', 'Bacon, cooked'], ['hot dog', 'Hot dog'], ['hamburger', 'Hamburger'], ['cheeseburger', 'Cheeseburger'],
  ['pizza', 'Pizza, cheese, from restaurant or fast food, medium crust'], ['french fry', 'Potato, french fries'], ['potato', 'Potato, boiled'], ['mashed potato', 'Potato, mashed'], ['fried potato', 'Potato, home fries'], ['potato chip', 'Potato chips, plain'],
  ['salad', 'Lettuce, salad with assorted vegetables including tomatoes and/or carrots, no dressing'], ['tomato', 'Tomatoes, raw'], ['cucumber', 'Cucumber, raw'], ['carrot', 'Carrots, raw'], ['onion', 'Onions, raw'], ['cabbage', 'Cabbage, green, raw'], ['pepper', 'Peppers, raw'],
  ['soup', 'Soup'], ['borscht', 'Soup, borscht'], ['dumpling', 'Wonton, dumpling or pot sticker, steamed'], ['pancake', 'Pancakes, plain'], ['crepe', 'Crepe, plain'],
  ['cheese', 'Cheese'], ['cottage cheese', 'Cottage cheese, farmer\'s'], ['yogurt', 'Yogurt, plain'], ['sour cream', 'Sour cream, regular'], ['butter', 'Butter'], ['mayonnaise', 'Mayonnaise, regular'], ['oil', 'Olive oil'],
  ['apple', 'Apple, raw'], ['banana', 'Banana, raw'], ['orange', 'Orange, raw'], ['grape', 'Grapes, raw'], ['strawberry', 'Strawberries, raw'], ['pear', 'Pear, raw'], ['nut', 'Nuts'],
  ['chocolate', 'Chocolate candy'], ['cake', 'Cake or cupcake'], ['cookie', 'Cookie'], ['ice cream', 'Ice cream'], ['apple pie', 'Pie, apple'], ['mcflurry', 'McFlurry Original (McDonald\'s)'], ['mcsundae', 'McSundae Original (McDonald\'s)'], ['sugar', 'Sugar'], ['honey', 'Honey'], ['jam', 'Jam'], ['candy', 'Candy'],
  ['water', 'Water'], ['milk', 'Milk'], ['coffee', 'Coffee, brewed'], ['tea', 'Tea, hot, leaf, black'], ['green tea', 'Tea, hot, leaf, green'], ['juice', 'Fruit juice'], ['cola', 'Soft drink, cola'], ['diet cola', 'Soft drink, cola, diet'], ['soft drink', 'Soft drink'], ['lemonade', 'Lemonade, fruit flavored drink'], ['energy drink', 'Energy Drink'],
  ['beer', 'Beer'], ['wine', 'Wine, red'], ['white wine', 'Wine, white'], ['champagne', 'Wine, sparkling'], ['vodka', 'Vodka'], ['whiskey', 'Whiskey'], ['cognac', 'Brandy'], ['brandy', 'Brandy'], ['rum', 'Rum'], ['gin', 'Gin'], ['tequila', 'Tequila'], ['liqueur', 'Liqueur'], ['cider', 'Hard cider'], ['cocktail', 'Cocktail'],
];

/** Words of British English, German and everyday speech, and the table's words for them. Whole words only; longer ones first. */
export const WORDS: [string, string][] = [
  // English
  ['coca cola', 'cola'], ['coke', 'cola'], ['pepsi', 'cola'], ['cola zero', 'diet cola'], ['coke zero', 'diet cola'], ['soda', 'soft drink'], ['fizzy drink', 'soft drink'],
  ['fries', 'french fries'], ['french fries', 'french fries'], ['crisps', 'potato chips'], ['chips', 'french fries'], ['potato chips', 'potato chips'], ['tortilla chips', 'tortilla chips'],
  ['porridge', 'oatmeal'], ['oats', 'oatmeal'], ['yoghurt', 'yogurt'], ['yoghourt', 'yogurt'], ['aubergine', 'eggplant'], ['courgette', 'summer squash'], ['zucchini', 'summer squash'], ['prawns', 'shrimp'], ['prawn', 'shrimp'],
  ['mince', 'ground beef'], ['minced meat', 'ground beef'], ['sweets', 'candy'], ['biscuits', 'cookie'], ['burger', 'hamburger'], ['whisky', 'whiskey'], ['scotch', 'whiskey'], ['bourbon', 'whiskey'], ['prosecco', 'champagne'], ['sparkling wine', 'champagne'],
  ['omelette', 'omelet'], ['doughnut', 'doughnut'], ['donut', 'doughnut'], ['spaghetti bolognese', 'pasta bolognese'], ['bolognese', 'pasta bolognese'], ['pasta bolognese', 'pasta bolognese'], ['spaghetti carbonara', 'pasta carbonara'], ['carbonara', 'pasta carbonara'], ['pasta carbonara', 'pasta carbonara'], ['pizza margherita', 'pizza'], ['margherita', 'pizza'], ['pizza salami', 'pizza pepperoni'], ['latte macchiato', 'latte'], ['flat white', 'latte'], ['cafe latte', 'latte'], ['caffe latte', 'latte'], ['mash', 'mashed potato'], ['pelmeni', 'dumpling'], ['pierogi', 'dumpling'], ['vareniki', 'dumpling no meat'], ['gyoza', 'dumpling'], ['blini', 'crepe'], ['kasha', 'buckwheat groats'], ['shashlik', 'shish kabob'], ['kebab', 'shish kabob'], ['shawarma', 'gyro sandwich'], ['doner', 'gyro sandwich'], ['schnitzel', 'chicken fillet breaded'], ['cutlet', 'meatballs with sauce'], ['curd', 'cottage cheese'], ['quark', 'cottage cheese'], ['cappuccino', 'cappuccino'], ['espresso', 'espresso'], ['americano', 'coffee brewed'], ['latte', 'latte'],
  // German
  ['ei', 'egg'], ['eier', 'egg'], ['spiegelei', 'fried egg'], ['ruhrei', 'scrambled egg'], ['brot', 'bread'], ['brotchen', 'roll'], ['semmel', 'roll'], ['vollkornbrot', 'whole wheat bread'], ['kase', 'cheese'], ['wurst', 'sausage'], ['bratwurst', 'bratwurst'], ['schinken', 'ham'], ['speck', 'bacon'],
  ['hahnchen', 'chicken'], ['huhn', 'chicken'], ['pute', 'turkey'], ['schwein', 'pork'], ['schweinefleisch', 'pork'], ['rind', 'beef'], ['rindfleisch', 'beef'], ['hackfleisch', 'ground beef'], ['fisch', 'fish'], ['lachs', 'salmon'], ['thunfisch', 'tuna'],
  ['kartoffel', 'potato'], ['kartoffeln', 'potato'], ['pommes', 'french fries'], ['kartoffelpuree', 'mashed potato'], ['bratkartoffeln', 'fried potato'], ['reis', 'rice'], ['nudeln', 'pasta'], ['haferflocken', 'oatmeal'], ['musli', 'granola'],
  ['suppe', 'soup'], ['salat', 'salad'], ['tomate', 'tomato'], ['tomaten', 'tomato'], ['gurke', 'cucumber'], ['mohre', 'carrot'], ['karotte', 'carrot'], ['zwiebel', 'onion'], ['kohl', 'cabbage'], ['sauerkraut', 'sauerkraut'], ['pilze', 'mushroom'], ['paprika', 'pepper'], ['bohnen', 'beans'], ['erbsen', 'peas'], ['linsen', 'lentils'],
  ['apfel', 'apple'], ['banane', 'banana'], ['birne', 'pear'], ['trauben', 'grape'], ['erdbeeren', 'strawberry'], ['nusse', 'nut'], ['butter', 'butter'], ['quark', 'cottage cheese'], ['joghurt', 'yogurt'], ['sahne', 'cream'], ['ol', 'oil'], ['zucker', 'sugar'], ['honig', 'honey'], ['marmelade', 'jam'],
  ['kuchen', 'cake'], ['keks', 'cookie'], ['kekse', 'cookie'], ['schokolade', 'chocolate'], ['eis', 'ice cream'], ['pfannkuchen', 'pancake'],
  ['wasser', 'water'], ['milch', 'milk'], ['kaffee', 'coffee'], ['tee', 'tea'], ['saft', 'juice'], ['orangensaft', 'orange juice'], ['apfelsaft', 'apple juice'], ['limonade', 'lemonade'], ['bier', 'beer'], ['wein', 'wine'], ['rotwein', 'red wine'], ['weisswein', 'white wine'], ['sekt', 'champagne'], ['wodka', 'vodka'], ['schnaps', 'vodka'], ['radler', 'light beer'], ['pils', 'beer'], ['pilsner', 'beer'], ['pilsener', 'beer'], ['helles', 'beer'], ['weizen', 'beer'], ['weissbier', 'beer'], ['hefeweizen', 'beer'], ['kolsch', 'beer'],
  ['milchkaffee', 'latte'], ['filterkaffee', 'coffee'], ['kakao', 'cocoa'], ['eistee', 'iced tea'], ['mineralwasser', 'water'], ['sprudel', 'water'], ['apfelschorle', 'fruit juice drink'], ['schorle', 'fruit juice drink'], ['weinschorle', 'wine spritzer'], ['spezi', 'cola'], ['gluhwein', 'red wine'],
  ['schokosauce', 'chocolate syrup'], ['schokososse', 'chocolate syrup'], ['schoko', 'chocolate'], ['sosse', 'sauce'], ['senf', 'mustard'], ['mayo', 'mayonnaise'], ['curry', 'curry'], ['currywurst', 'bratwurst'], ['wiener', 'hot dog'], ['frikadelle', 'meatballs with sauce'], ['boulette', 'meatballs with sauce'], ['hahnchenbrust', 'chicken breast'], ['spatzle', 'noodle'], ['knodel', 'dumpling no meat'], ['maultaschen', 'dumpling'], ['auflauf', 'casserole'], ['eintopf', 'stew'], ['gulasch', 'goulash'], ['aufschnitt', 'bologna'], ['fleischwurst', 'bologna'], ['mortadella', 'bologna'], ['gouda', 'cheese gouda'], ['emmentaler', 'cheese swiss'], ['frischkase', 'cream cheese'], ['schmand', 'sour cream'], ['krauterquark', 'cottage cheese'],
  ['brezel', 'soft pretzel'], ['breze', 'soft pretzel'], ['laugenbrezel', 'soft pretzel'], ['berliner', 'doughnut'], ['krapfen', 'doughnut'], ['waffel', 'waffle'], ['torte', 'cake'], ['kasekuchen', 'cheesecake'], ['apfelkuchen', 'apple pie'], ['franzbrotchen', 'cinnamon bun'], ['zimtschnecke', 'cinnamon bun'],
  ['orange', 'orange'], ['orangen', 'orange'], ['mandarinen', 'tangerine'], ['clementinen', 'tangerine'], ['pfirsich', 'peach'], ['himbeeren', 'raspberries'], ['heidelbeeren', 'blueberries'], ['kirschen', 'cherries'], ['zitrone', 'lemon'], ['blumenkohl', 'cauliflower'], ['spinat', 'spinach'], ['mais', 'corn'], ['knoblauch', 'garlic'], ['champignons', 'mushroom'], ['erdnusse', 'peanuts'], ['mandeln', 'almonds'],
];

/**
 * Russian and Ukrainian words by their beginning, since their endings change ("борщ", "борща", "борщом"). The longest
 * beginning that fits is taken. In the table's words.
 */
export const STEMS: Record<string, string> = {
  яйц: 'egg', яйк: 'egg', яичниц: 'fried egg', яєчн: 'fried egg', омлет: 'omelet',
  хлеб: 'bread', хліб: 'bread', батон: 'white bread', булк: 'roll', булочк: 'roll', тост: 'toast', бутерброд: 'sandwich', сэндвич: 'sandwich', сендвіч: 'sandwich',
  сыр: 'cheese', сир: 'cheese', творог: 'cottage cheese', творож: 'cottage cheese', сметан: 'sour cream', масл: 'butter', йогурт: 'yogurt', кефир: 'kefir', кефір: 'kefir', молок: 'milk', сливк: 'cream', вершк: 'cream', майонез: 'mayonnaise',
  колбас: 'bologna', ковбас: 'bologna', сосиск: 'hot dog', сардельк: 'sausage', ветчин: 'ham', шинк: 'ham', бекон: 'bacon',
  куриц: 'chicken', курк: 'chicken', курин: 'chicken', куряч: 'chicken', индейк: 'turkey', індичк: 'turkey', свинин: 'pork', свин: 'pork', говядин: 'beef', яловичин: 'beef', фарш: 'ground beef', котлет: 'meatballs with sauce', стейк: 'steak', шашлык: 'shish kabob', шашлик: 'shish kabob', печен: 'liver', печінк: 'liver',
  рыб: 'fish', риб: 'fish', лосос: 'salmon', семг: 'salmon', тунец: 'tuna', тунц: 'tuna', селедк: 'herring', сельд: 'herring', оселед: 'herring', креветк: 'shrimp',
  картошк: 'potato', картофел: 'potato', картопл: 'potato', пюре: 'mashed potato', фри: 'french fries', чипс: 'potato chips', рис: 'rice', гречк: 'buckwheat groats', гречан: 'buckwheat groats', гречнев: 'buckwheat groats', макарон: 'pasta', спагетти: 'spaghetti', спагеті: 'spaghetti', паст: 'pasta', лапш: 'noodle', локшин: 'noodle', овсянк: 'oatmeal', вівсянк: 'oatmeal', каш: 'oatmeal', мюсли: 'granola',
  суп: 'soup', борщ: 'borscht', бульон: 'broth', бульйон: 'broth', пельмен: 'dumpling', вареник: 'dumpling no meat', блин: 'crepe', млинц: 'crepe', оладь: 'pancake', сырник: 'pancake', пицц: 'pizza', піц: 'pizza', бургер: 'hamburger', гамбургер: 'hamburger', шаурм: 'gyro sandwich', плов: 'rice pilaf', голубц: 'stuffed cabbage rolls', суши: 'sushi', суші: 'sushi', ролл: 'sushi roll',
  салат: 'salad', помидор: 'tomato', томат: 'tomato', огурц: 'cucumber', огурец: 'cucumber', огірк: 'cucumber', огірок: 'cucumber', морков: 'carrot', моркв: 'carrot', лук: 'onion', цибул: 'onion', капуст: 'cabbage', перец: 'pepper', перц: 'pepper', гриб: 'mushroom', фасол: 'beans', квасол: 'beans', горох: 'peas', горош: 'peas', кукуруз: 'corn', свекл: 'beets', буряк: 'beets', брокколи: 'broccoli', авокадо: 'avocado',
  яблок: 'apple', яблук: 'apple', банан: 'banana', апельсин: 'orange', мандарин: 'tangerine', груш: 'pear', виноград: 'grape', клубник: 'strawberry', полуниц: 'strawberry', арбуз: 'watermelon', кавун: 'watermelon', дын: 'cantaloupe', персик: 'peach', слив: 'plum', вишн: 'cherries', лимон: 'lemon', орех: 'nut', горіх: 'nut', изюм: 'raisins',
  шоколад: 'chocolate', конфет: 'candy', цукерк: 'candy', торт: 'cake', пирож: 'cake', тістечк: 'cake', пирог: 'pie', печень: 'cookie', печив: 'cookie', морожен: 'ice cream', морозив: 'ice cream', сахар: 'sugar', цукор: 'sugar', цукр: 'sugar', мед: 'honey', варень: 'jam', варенн: 'jam', джем: 'jam', круассан: 'croissant', пончик: 'doughnut', вафл: 'waffle',
  вод: 'water', кофе: 'coffee', кав: 'coffee', капучино: 'cappuccino', латте: 'latte', эспрессо: 'espresso', чай: 'tea', чая: 'tea', чаю: 'tea', сок: 'juice', сік: 'juice', соку: 'juice', компот: 'fruit drink', кола: 'cola', колу: 'cola', колы: 'cola', лимонад: 'lemonade', энергетик: 'energy drink', какао: 'cocoa',
  пив: 'beer', вин: 'wine', шампанск: 'champagne', водк: 'vodka', горілк: 'vodka', виски: 'whiskey', віскі: 'whiskey', коньяк: 'brandy', ром: 'rum', джин: 'gin', текил: 'tequila', ликер: 'liqueur', лікер: 'liqueur', сидр: 'cider', коктейл: 'cocktail',
  красн: 'red', червон: 'red', бел: 'white', біл: 'white', зелен: 'green', черн: 'black', чорн: 'black', жарен: 'fried', смажен: 'fried', варен: 'boiled', запечен: 'baked', копчен: 'smoked',
};
