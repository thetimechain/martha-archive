// What each show was, in two sentences the episode records support. The research notes stored with
// the shows are about how the list was made, so they are not shown.

export type ShowText = { description: [string, string]; network?: string; years?: string };

export const SHOW_TEXT: Record<string, ShowText> = {
  "holiday-special": {
    network: "PBS, Lifetime, CBS and Hallmark Channel",
    description: [
      "One-off programs for Christmas, Halloween, Easter and summer grilling.",
      "The first, Holiday Entertaining with Martha Stewart, was shown on PBS in 1986.",
    ],
  },
  "martha-stewart-living": {
    network: "Syndicated, CBS and Hallmark Channel",
    description: [
      "A half-hour of cooking, gardening, crafts and housekeeping, and the longest-running of the shows.",
      "Its first four seasons had 30 episodes each; from the fifth, in 1997, it was a daily program, and it ended in February 2004.",
    ],
  },
  "from-marthas-kitchen": {
    description: [
      "Half-hour cooking programs, each built around a theme such as kid-friendly foods or a Southern-style Easter.",
      "The dated episodes here run from 2001 to 2004.",
    ],
  },
  "martha-stewart-show": {
    network: "Syndicated, from NBC",
    description: [
      "A weekday hour of cooking, crafts and conversation with guests, for seven seasons from September 2005 to May 2012.",
      "The calendar of its broadcasts can be worked out, but most of the titles have not been found.",
    ],
  },
  "apprentice-martha-stewart": {
    years: "2005",
    description: [
      "One season of the business competition, with Martha Stewart in the boardroom.",
      "Dawna Stone won it in the last of its 16 episodes.",
    ],
  },
  "martha-bakes": {
    network: "PBS and Hallmark Channel",
    description: [
      "A half-hour baking course in eleven seasons of thirteen episodes, each on one subject, such as pound cake, puff pastry or lemons.",
      "The ninth season is all cookies, from Scandinavia to Greece.",
    ],
  },
  "cooking-school": {
    network: "PBS and Hallmark Channel",
    description: [
      "Half-hour lessons in the basics, one at a time: eggs, stocks, braising, rice.",
      "The fifth season draws on the cooking of the Arabian Gulf.",
    ],
  },
  "martha-and-snoops": {
    description: [
      "Martha Stewart and Snoop Dogg make dinner with celebrity guests.",
      "Its third season was a cooking competition under a new name, Martha & Snoop’s Potluck Party Challenge.",
    ],
  },
  "martha-knows-best": {
    description: [
      "A season of work on the gardens and grounds of Martha’s farm in Bedford, New York, with friends calling in by video.",
      "It goes from container gardens in July 2020 to a winter table in December.",
    ],
  },
  "martha-gets-down-and-dirty": {
    description: [
      "Eight episodes on the farm in Bedford, with its trees, chickens, azaleas and vegetable garden.",
      "Al Roker, Tiffany Haddish and Jesse Tyler Ferguson are among the visitors.",
    ],
  },
  "martha-cooks": {
    description: [
      "Half-hour cooking programs, five seasons of ten, each on one dish, ingredient or cuisine.",
      "Jacques Pépin and Jean-Georges Vongerichten are among the guests.",
    ],
  },
  "martha-holidays": {
    network: "The Roku Channel",
    description: [
      "Half-hour programs for Thanksgiving, Hanukkah, Christmas and New Year’s Eve.",
      "There were seven in 2022 and six in 2023.",
    ],
  },
};
