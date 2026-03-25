window.DEMO_BOOK_LIBRARY = [
  { id: "d1", title: "The Body Keeps the Score", author: "Bessel van der Kolk", category: "read", rating: 5, year: 2014, avgRating: 4.38 },
  { id: "d2", title: "Maybe You Should Talk to Someone", author: "Lori Gottlieb", category: "read", rating: 5, year: 2019, avgRating: 4.38 },
  { id: "d3", title: "Ways of Seeing", author: "John Berger", category: "read", rating: 4, year: 1972, avgRating: 4.23 },
  { id: "d4", title: "Educated", author: "Tara Westover", category: "read", rating: 5, year: 2018, avgRating: 4.47 },
  { id: "d5", title: "The Creative Act", author: "Rick Rubin", category: "read", rating: 4, year: 2023, avgRating: 4.19 },
  { id: "d6", title: "The Story of Art", author: "E.H. Gombrich", category: "read", rating: 4, year: 1950, avgRating: 4.31 },
  { id: "d7", title: "Just Kids", author: "Patti Smith", category: "read", rating: 5, year: 2010, avgRating: 4.19 },
  { id: "d8", title: "Feeling Good", author: "David D. Burns", category: "read", rating: 3, year: 1980, avgRating: 4.17 },
  { id: "d9", title: "Greenlights", author: "Matthew McConaughey", category: "read", rating: 2, year: 2020, avgRating: 4.02 },
  { id: "d10", title: "On Photography", author: "Susan Sontag", category: "read", rating: 3, year: 1977, avgRating: 4.04 },
  { id: "d11", title: "Art as Therapy", author: "Alain de Botton", category: "to-read", rating: 0, year: 2013, avgRating: 3.93 },
  { id: "d12", title: "The Artist's Way", author: "Julia Cameron", category: "to-read", rating: 0, year: 1992, avgRating: 4.13 },
  { id: "d13", title: "Born a Crime", author: "Trevor Noah", category: "to-read", rating: 0, year: 2016, avgRating: 4.47 },
  { id: "d14", title: "The Glass Castle", author: "Jeannette Walls", category: "to-read", rating: 0, year: 2005, avgRating: 4.31 },
  { id: "d15", title: "The Anxious Generation", author: "Jonathan Haidt", category: "to-read", rating: 0, year: 2024, avgRating: 4.32 },
  { id: "d16", title: "A Little Life", author: "Hanya Yanagihara", category: "to-read", rating: 0, year: 2015, avgRating: 4.31 }
];

window.DEMO_SUGGESTED_POOL = window.DEMO_BOOK_LIBRARY
  .filter((b) => b.category === "to-read")
  .map((b) => ({
    id: b.id,
    title: b.title,
    author: b.author,
    category: "to-read",
    blurb: `Goodreads avg ${b.avgRating}/5 - demo profile to-read book.`,
    avgRating: b.avgRating,
  }));
