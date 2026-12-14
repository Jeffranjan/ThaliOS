import { createHash } from "node:crypto";
import postgres from "postgres";

const groups = [
  { name: "Starters", items: [
    ["Paneer Tikka", "VEG", [["Half", 18000], ["Full", 32000]]],
    ["Hara Bhara Kebab", "VEG", 14500], ["Chicken Tikka", "NON_VEG", 24000], ["Egg Pakora", "EGG", 11000],
  ] },
  { name: "Main Course", items: [
    ["Dal Makhani", "VEG", [["Half", 15000], ["Full", 26500]]],
    ["Shahi Paneer", "VEG", 28000], ["Butter Chicken", "NON_VEG", 33500], ["Egg Curry", "EGG", 19500],
  ] },
  { name: "Indian Breads", items: [
    ["Butter Naan", "VEG", 5000], ["Tandoori Roti", "VEG", 2800], ["Garlic Naan", "VEG", 6500], ["Lachha Paratha", "VEG", 6000],
  ] },
  { name: "Rice & Biryani", items: [
    ["Veg Biryani", "VEG", 21500], ["Chicken Biryani", "NON_VEG", [["Regular", 25000], ["Large", 36500]]],
    ["Egg Biryani", "EGG", 22000], ["Jeera Rice", "VEG", 13000],
  ] },
  { name: "South Indian", items: [
    ["Masala Dosa", "VEG", 12500], ["Idli Sambar", "VEG", 8000], ["Medu Vada", "VEG", 8500], ["Egg Dosa", "EGG", 15000],
  ] },
  { name: "Beverages & Desserts", items: [
    ["Sweet Lassi", "VEG", 8500], ["Cold Coffee", "VEG", [["Regular", 11000], ["Large", 15000]]],
    ["Gulab Jamun", "VEG", 7500], ["Kulfi", "VEG", 9500],
  ] },
];

function seedId(key) {
  const hash = createHash("sha256").update("thali-os-dev-menu:" + key).digest("hex");
  return [hash.slice(0, 8), hash.slice(8, 12), "4" + hash.slice(13, 16), "8" + hash.slice(17, 20), hash.slice(20, 32)].join("-");
}

async function seed() {
  const uri = process.env.MENU_SEED_DATABASE_URL;
  const endpoint = uri && URL.parse(uri);
  if (!endpoint || !["postgresql:", "postgres:"].includes(endpoint.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)) {
    throw new Error("Set MENU_SEED_DATABASE_URL to a disposable local PostgreSQL database.");
  }
  const db = postgres(uri, { max: 1, connect_timeout: 10 });
  try {
    const stats = await db.begin(async (tx) => {
      await tx`lock table public.categories, public.menu_items in share row exclusive mode`;
      const allowedCategories = new Set(groups.map(group => seedId("category:" + group.name)));
      const allowedItems = new Set(groups.flatMap(group => group.items.map(([name]) => seedId("item:" + name))));
      const existingCategories = await tx`select id from public.categories`;
      const existingItems = await tx`select id from public.menu_items`;
      if (existingCategories.some(row => !allowedCategories.has(row.id)) || existingItems.some(row => !allowedItems.has(row.id))) {
        throw new Error("The database already has menu data outside this seed. Nothing was inserted.");
      }
      let categoryCount = 0, itemCount = 0, variantCount = 0;
      for (const [groupIndex, group] of groups.entries()) {
        const categoryId = seedId("category:" + group.name);
        const insertedCategory = await tx`
          insert into public.categories(id,name,sort_order) values (${categoryId},${group.name},${groupIndex})
          on conflict (id) do nothing returning id
        `;
        categoryCount += insertedCategory.length;
        for (const [itemIndex, [name, diet, price]] of group.items.entries()) {
          const id = seedId("item:" + name);
          const code = "DEV-" + name.toUpperCase().replaceAll(" ", "-");
          const fixed = typeof price === "number";
          const available = name !== "Kulfi" && name !== "Medu Vada";
          const tax = name === "Butter Naan" ? 0 : name === "Cold Coffee" ? 1800 : null;
          const inclusive = tax === null ? null : name === "Cold Coffee";
          const insertedItem = await tx`
            insert into public.menu_items(id,category_id,name,code,dietary_type,pricing_type,price_paise,tax_rate_bps,tax_inclusive,is_available,sort_order)
            values (${id},${categoryId},${name},${code},${diet},${fixed ? "FIXED" : "VARIANT"},${fixed ? price : null},${tax},${inclusive},${available},${itemIndex})
            on conflict (id) do nothing returning id
          `;
          itemCount += insertedItem.length;
          if (insertedItem.length && !fixed) {
            for (const [variantIndex, [label, paise]] of price.entries()) {
              await tx`
                insert into public.menu_item_variants(id,menu_item_id,name,price_paise,sort_order,is_available)
                values (${seedId("variant:" + name + ":" + label)},${id},${label},${paise},${variantIndex},${name !== "Cold Coffee" || label !== "Large"})
              `;
              variantCount++;
            }
          }
        }
      }
      return { categoryCount, itemCount, variantCount };
    });
    console.log(`Inserted ${stats.categoryCount} categories, ${stats.itemCount} items and ${stats.variantCount} variants.`);
  } finally {
    await db.end({ timeout: 3 });
  }
}

seed().catch(error => {
  console.error(error instanceof Error && /^Set MENU_SEED_DATABASE_URL|^The database already has/.test(error.message) ? error.message : "Menu seed failed. Check the local connection and apply the migrations before seeding.");
  process.exitCode = 1;
});
