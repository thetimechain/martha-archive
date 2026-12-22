// The subjects on /topics: how they are grouped, which words find them, and the short introductions.
// Every sentence here states something the episode records show. Counts are never written here.
import { subjectSlug } from "./subjects.js";

export type Subject = {
  label: string;
  /** Page address when it is not the label. */
  slug: string;
  group: string;
  /** Words or phrases that find it in a tag, a title or a segment. Singular and plural match alike. */
  terms: string[];
  /** Phrases that hold one of the words and mean something else. */
  not: string[];
  /** Broad words that say too little in a title: only the record's own topics and tags count. */
  tagsOnly: boolean;
  shows: string[];
  /** People whose credit in an episode counts as the subject. */
  guests: string[];
  /** Listed however few episodes there are. */
  always: boolean;
  h1: string;
  intro: string | null;
};

type Options = Partial<Omit<Subject, "label" | "group" | "terms">> & { terms?: string[]; also?: string[] };

const groups: [string, (string | [string, Options])[]][] = [
  [
    "Holidays and seasons",
    [
      ["Christmas", {
        slug: "christmas-episodes",
        also: ["christmas eve", "gingerbread house", "chrusciki"],
        h1: "Christmas episodes",
        intro: "Cookies, wreaths, ornaments, trees and gingerbread houses, on the daily shows and in a run of holiday specials that began in the 1980s.",
      }],
      ["Thanksgiving", {
        slug: "thanksgiving-episodes",
        h1: "Thanksgiving episodes",
        intro: "Turkey, stuffing, pies and the table they are served on. Martha Holidays opens with three Thanksgiving episodes: the turkey, the sides and the pies.",
      }],
      ["Halloween", {
        slug: "halloween-episodes",
        also: ["haunted house", "pumpkin carving"],
        h1: "Halloween episodes",
        intro: "Pumpkin carving, costumes, caramel apples and party food. Two Hallmark Channel specials, in 2010 and 2011, are given over to the holiday.",
      }],
      ["Easter", {
        slug: "easter-episodes",
        h1: "Easter episodes",
        intro: "Dyed eggs, a lamb cake, baskets and brunch, and a 2011 special called Martha Stewart’s Egg-cellent Easter.",
      }],
      ["Valentine’s Day", { terms: ["valentine"] }],
      "Mother’s Day",
      ["Weddings", {
        slug: "wedding-episodes",
        also: ["bridal", "bridesmaid"],
        h1: "Wedding episodes",
        intro: "Cakes, bouquets, dresses and buffets. In 1998 the show went to Vera Wang for wedding dresses and to Nevis for a wedding, from the preparations to the day itself.",
      }],
      "Birthdays",
      ["Holidays", { tagsOnly: true }],
      ["Spring", { not: ["spring roll", "springform", "spring form", "spring onion"] }],
      ["Summer", { not: ["summer squash"] }],
      ["Fall", { also: ["autumn"] }],
      "Winter",
    ],
  ],
  [
    "Baking and sweets",
    [
      ["Baking", { tagsOnly: true }],
      ["Cakes", {
        slug: "cake-recipes",
        not: ["crab cake", "fish cake", "cake stand", "corn cake"],
        h1: "Cakes",
        intro: "Martha Bakes gives whole episodes to yellow cake, pound cake, devil’s food, bundt cakes and sponge. A 1997 lesson, Wedding Cake 101, takes on the tiers.",
      }],
      ["Cookies", {
        slug: "cookies",
        also: ["biscotti", "shortbread", "macaroon", "snickerdoodle"],
        h1: "Cookies",
        intro: "The ninth season of Martha Bakes is all cookies, traveling from Scandinavia to Italy, Greece and Great Britain. Martha Stewart Living had a segment of its own for them, Cookie of the Week.",
      }],
      ["Pies", {
        slug: "pie-recipes",
        not: ["tamale pie", "spaghetti pie"],
        h1: "Pies",
        intro: "Fruit pies, pumpkin pies and pot pies. The crust is a subject of its own: Martha Bakes has episodes on pâte brisée, pâte sucrée and press-in crusts.",
      }],
      ["Bread", {
        slug: "bread-recipes",
        also: ["brioche", "focaccia", "sourdough", "baguette", "challah"],
        not: ["bread pudding", "bread board", "bread box"],
        h1: "Bread",
        intro: "Loaves, rolls, flatbreads and sweet doughs. Martha Bakes returns to bread again and again, from Yeast Breads in its first season to Decorative Breads in its tenth.",
      }],
      "Tarts",
      "Pastry",
      ["Chocolate", { also: ["cocoa"] }],
      "Cupcakes",
      "Gingerbread",
      "Brownies",
      "Cheesecake",
      "Meringue",
      "Soufflés",
      "Croissants",
      "Caramel",
      "Puddings",
      "Ice cream",
      ["Candy", { not: ["candy corn"] }],
      "Desserts",
      "Layer cake",
      "French pastry",
      "Regional baking",
      "Holiday baking",
      "Cookie of the week",
    ],
  ],
  [
    "Cooking",
    [
      ["Cooking", { tagsOnly: true }],
      "Breakfast",
      "Brunch",
      ["Eggs", { not: ["easter egg", "egg dyeing", "egg cream", "egg decorating"] }],
      "Soups",
      "Stews",
      "Salads",
      "Sandwiches",
      ["Pasta", { also: ["spaghetti", "lasagna", "linguine", "ravioli", "gnocchi"] }],
      ["Mac and cheese", {
        slug: "mac-and-cheese",
        also: ["macaroni and cheese", "mac n cheese"],
        always: true,
        h1: "Macaroni and cheese",
        intro: "Martha Stewart Living taught it as a basic lesson, Macaroni and Cheese 101. Martha & Snoop’s Potluck Dinner Party made a contest of it in 2018.",
      }],
      "Pizza",
      "Risotto",
      ["Rice", { not: ["rice paper", "rice krispie"] }],
      ["Beans", { not: ["vanilla bean", "coffee bean", "jelly bean", "bean bag"] }],
      ["Cheese", { not: ["cream cheese", "cheese straw"] }],
      "Grilling",
      "Stuffing",
      ["Preserving", { also: ["canning", "jam", "pickle"] }],
      "Hors d’oeuvres",
      "Cocktails",
      "Comfort food",
      "Cardamom",
    ],
  ],
  [
    "Meat, fish and poultry",
    [
      ["Meat", { tagsOnly: true }],
      ["Poultry", { tagsOnly: true }],
      ["Chicken", { not: ["chicken coop", "chicken keeping", "chicken breed"] }],
      ["Turkey", { not: ["turkey hill"] }],
      "Beef",
      "Pork",
      "Lamb",
      "Steak",
      ["Fish", { not: ["fish print"] }],
      "Salmon",
      "Seafood",
      "Shrimp",
      "Lobster",
      "Oysters",
    ],
  ],
  [
    "Fruit and vegetables",
    [
      "Vegetables",
      ["Pumpkins", {
        slug: "pumpkin-recipes",
        h1: "Pumpkins",
        intro: "Pumpkins to eat and pumpkins to carve. Martha Bakes and Martha Knows Best each have an episode about nothing else.",
      }],
      "Tomatoes",
      "Potatoes",
      "Mushrooms",
      ["Corn", { not: ["candy corn", "corn maze", "corn husk"] }],
      "Onions",
      "Garlic",
      "Spinach",
      "Herbs",
      "Apples",
      "Pears",
      "Lemons",
      "Citrus",
      ["Berries", { terms: ["berry", "strawberry", "blueberry", "raspberry"] }],
      "Cranberries",
      "Cherries",
      "Figs",
      "Coconut",
      ["Nuts", { also: ["almond", "pecan", "walnut", "pistachio", "hazelnut"], not: ["nut frame"] }],
    ],
  ],
  [
    "Cuisines",
    [
      ["Italian cooking", {
        slug: "italian-cooking",
        terms: ["italian", "italy", "tuscan", "risotto", "tuscany"],
        h1: "Italian cooking",
        intro: "Cooking School taught Italian Favorites, Martha Cooks made Rustic Italian Cuisine, and Martha Bakes has two episodes on Italian cookies.",
      }],
      ["French cooking", {
        slug: "french-cooking",
        terms: ["french", "france", "bistro", "provence"],
        not: ["french fry", "french toast", "french door"],
        h1: "French cooking",
        intro: "Bistro dishes and pastry. Cooking School has French Bistro Classics, Martha Cooks has French Bistro Night, and Martha Bakes has French pastry, French classics and French cookies.",
      }],
      ["Mexican cooking", {
        slug: "mexican-cooking",
        terms: ["mexican", "mexico", "tamale", "taco", "enchilada", "quesadilla", "guacamole", "mole"],
        not: ["new mexico", "tamale pie"],
        h1: "Mexican cooking",
        intro: "Diana Kennedy came to make tamales in 2003, a year after an episode built around a Mexican buffet. Martha Cooks returned to the subject in 2024.",
      }],
      ["Japanese cooking and craft", { slug: "japanese", terms: ["japanese", "japan", "tokyo", "sushi", "sashimi"] }],
      ["Middle Eastern cooking", { slug: "middle-eastern", terms: ["middle eastern", "arabian"] }],
      ["Southern cooking", { slug: "southern", terms: ["southern", "soul food", "low country"] }],
      ["International cooking", { tagsOnly: true }],
    ],
  ],
  [
    "Garden and flowers",
    [
      ["Gardening", {
        slug: "gardening-episodes",
        also: ["garden", "planting", "compost", "pruning", "greenhouse"],
        not: ["madison square garden", "garden cake"],
        h1: "Gardening",
        intro: "Beds, borders, bulbs, trees and compost. Two later series were made on the farm in Bedford, New York: Martha Knows Best on HGTV and Martha Gets Down and Dirty on Discovery+.",
      }],
      ["Flowers", { also: ["bouquet", "tulip", "peony", "lilac", "hydrangea"], not: ["sugar flower", "flower farm"] }],
      ["Roses", { not: ["rose mexicano", "secondhand rose", "rose water"] }],
      "Bulbs",
      "Trees",
      "Seeds",
      "Houseplants",
      "Containers",
      "Centerpieces",
      "Pruning",
    ],
  ],
  [
    "Home, craft and entertaining",
    [
      ["Home", { tagsOnly: true }],
      ["Crafts", {
        slug: "craft-episodes",
        h1: "Crafts",
        intro: "Paper, fabric, wax, clay and glitter, on the daily shows above all. The Martha Stewart Show set aside whole weeks for crafts.",
      }],
      ["Entertaining", { tagsOnly: true }],
      "Decorating",
      ["Organizing", { also: ["organize", "closet"] }],
      ["Cleaning", { also: ["laundry"] }],
      "Wreaths",
      "Ornaments",
      "Candles",
      "Gifts",
      "Furniture",
      "Collecting",
      ["Wellness", { tagsOnly: true }],
      ["Pottery and china", { slug: "pottery", terms: ["pottery", "porcelain", "china", "ceramic", "potter"] }],
      ["Sewing and textiles", { slug: "sewing", terms: ["sewing", "quilt", "knitting", "embroidery", "linen", "pillow", "curtain"] }],
      ["Table settings", { terms: ["table setting", "napkin", "place card", "tablecloth", "place setting"] }],
    ],
  ],
  [
    "People, animals and places",
    [
      ["Celebrity guests", {
        slug: "celebrity-guests",
        tagsOnly: true,
        h1: "Celebrity guests",
        intro: "Actors, musicians and athletes who came to cook, make something or talk, among them Aretha Franklin, Miss Piggy, Seth Rogen and Jennifer Garner.",
      }],
      ["Snoop Dogg", {
        slug: "snoop-dogg-episodes",
        terms: ["snoop", "snoop dogg"],
        shows: ["martha-and-snoops"],
        h1: "Snoop Dogg",
        intro: "He was a guest on The Martha Stewart Show in 2008 and again in 2009. From 2016 to 2020 the two were hosts together of Martha & Snoop’s Potluck Dinner Party on VH1.",
      }],
      ["Julia Child", {
        slug: "julia-child-episodes",
        guests: ["julia child"],
        always: true,
        h1: "Julia Child",
        intro: "Julia Child is credited in one episode in this archive, the holiday special Martha Stewart’s Home for the Holidays of 1995.",
      }],
      ["Pets", { tagsOnly: true, also: ["petkeeping"] }],
      ["Dogs", { also: ["puppy"], not: ["hot dog", "snoop dogg"] }],
      ["Birds", { also: ["parrot"], not: ["bird is the word"] }],
      ["Competition", { tagsOnly: true }],
      "Field trips",
      ["Travel", { tagsOnly: true }],
      ["Maine", {
        slug: "in-maine",
        also: ["skylands", "acadia"],
        always: true,
        h1: "Martha in Maine",
        intro: "Skylands, Martha’s house in Maine, is toured in 2001 and opens the fifth season of The Martha Stewart Show in 2009. Other trips go lobstering, hiking in Acadia National Park and to the Union County Fair.",
      }],
    ],
  ],
];

export const SUBJECTS: Subject[] = groups.flatMap(([group, list]) =>
  list.map((entry) => {
    const [label, o] = typeof entry === "string" ? [entry, {} as Options] : entry;
    return {
      label,
      slug: o.slug ?? subjectSlug(label),
      group,
      terms: [...(o.terms ?? [label]), ...(o.also ?? [])],
      not: o.not ?? [],
      tagsOnly: o.tagsOnly ?? false,
      shows: o.shows ?? [],
      guests: o.guests ?? [],
      always: o.always ?? false,
      h1: o.h1 ?? label,
      intro: o.intro ?? null,
    };
  }),
);

export const GROUPS = groups.map(([name]) => name);
/** Where a frequent tag goes when no group above claims it. */
export const OTHER_GROUP = "More subjects";
