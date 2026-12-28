import { MODULE_ID } from "./data.mjs";
import { registerCurrencySetting, registerCurrencyGuard, applyCurrency } from "./currency.mjs";
import { registerScrapCategory } from "./scrap.mjs";
import { registerLootTableSetting } from "./settings.mjs";
import { registerReleaseQueries, renderReleaseCard } from "./release.mjs";
import { openScrapReward } from "./reward-dialog.mjs";
import { registerSellQueries, addSellOption, registerSellWindowRefresh } from "./sell.mjs";
import { registerLootTableMenu } from "./table-editor.mjs";
import { sortScrapIntoLoot, registerContextMenuHooks } from "./sheets.mjs";
import { registerShop, renderShopCard, SHOP_HOOK } from "./shop.mjs";
import { openShopManager, registerShopManagerRefresh } from "./shop-manager.mjs";
import { openShopWindow, registerShopWindowRefresh } from "./shop-window.mjs";
import { addFerrondControls, refreshControls } from "./controls.mjs";
import { registerAugments, addAugmentItem } from "./augments.mjs";
import { registerIkonisTab } from "./ikonis-sheet.mjs";
import { makeIkonis, unmakeIkonis, installAugment, removeAugment } from "./ikonis.mjs";
import { cleanUpDhIkonis } from "./ikonis-migrate.mjs";
import { registerTechSetting, applyTech } from "./tech.mjs";
import { registerCraftedCategories, addProduct } from "./crafted-items.mjs";
import {
  registerDowntimeWatch, registerQuickActionsWatch, startProject, rollProject, buildConsumables, setRollReady,
  disassemble, studyPiece, renderBreakCard, registerStudyMoveSetting, applyStudyMove, designRecipe } from "./crafting.mjs";
import { registerArmorParts, registerArmorPartTab, installArmorPart, removeArmorPart } from "./armor-parts.mjs";
import { commission } from "./shop.mjs";
import { openWorkbench, registerWorkbenchRefresh } from "./workbench.mjs";
import { openCraftingOverview, registerCraftingOverviewRefresh } from "./crafting-overview.mjs";
import { registerCustomCrafting, renderDesignCard, requestDesign } from "./custom-crafting.mjs";
import { openRecipeEditor, registerRecipeEditorRefresh } from "./recipe-editor.mjs";
import {
  registerRustling, registerCywareWatch, registerSceneReset, renderCywareCard, renderViolentCard,
  setRustling, markCorruption, advanceStage, maintenance, useOverdrive, startNewScene, rollFearDie, setFearDieDue
} from "./rustling.mjs";
import { openRustling, registerRustlingRefresh } from "./rustling-window.mjs";
import { renderNextSteps, registerNextSteps } from "./next-steps.mjs";
import { openRustlingOverview, registerRustlingOverviewRefresh } from "./rustling-overview.mjs";
import { registerCalendar, registerCalendarClock, calendarApi, CALENDAR_HOOK } from "./calendar.mjs";
import { registerCalendarDisplay } from "./calendar-display.mjs";
import { openCalendar, registerCalendarRefresh } from "./calendar-window.mjs";
import { registerCalendarCards } from "./calendar-cards.mjs";
import { openAnnouncement } from "./lumenwerk.mjs";
import { registerCalendarRest } from "./calendar-rest.mjs";
import { registerExpenses, registerExpensesClock, expenseOf, setExpense, setPrices, prices, collectExpenses, addCharge, updateCharge, removeCharge } from "./expenses.mjs";
import { openExpenses, registerExpensesRefresh } from "./expenses-window.mjs";

Hooks.once("init", () => {
  registerCurrencySetting();
  registerCurrencyGuard();
  registerLootTableSetting();
  registerLootTableMenu();
  registerScrapCategory();
  registerReleaseQueries();
  registerSellQueries();
  registerShop();
  registerTechSetting();
  // Augments: weapon features (installed) and an inventory category (not installed).
  registerAugments();
  // Crafted things: devices, armor parts and blueprints get their own inventory sections.
  registerCraftedCategories();
  // Armor parts: armor features (installed) – one per armor.
  registerArmorParts();
  // Custom crafting: recipes worked out at the table (world setting), their features and the request query.
  registerCustomCrafting();
  // Rustling Transformation: the netshadow (GM rule) as a world setting; the rest lives on the characters.
  registerRustling();
  // Overdrive: Daggerheart's duality rolls are watched for the Cyware Roll; the GM gets Violent Override.
  registerCywareWatch();
  registerStudyMoveSetting();
  // Ferrond's calendar: the known years (world setting) and Foundry's calendar set to Ferrond's.
  registerCalendar();
  // After a long rest: the next day (automatically, after asking the GM, or not at all).
  registerCalendarRest();
  // Expenses: every character's lifestyle, collected on Debyte Day.
  registerExpenses();

  // For macros: game.modules.get("motherboard-ferrond").api.openScrapReward() etc.
  game.modules.get(MODULE_ID).api = {
    openScrapReward, openShopManager, openShopWindow,
    makeIkonis, unmakeIkonis, installAugment, removeAugment, addAugmentItem,
    openWorkbench, startProject, rollProject, buildConsumables, setRollReady, addProduct,
    commission, disassemble, studyPiece, installArmorPart, removeArmorPart, openCraftingOverview,
    openRecipeEditor, requestDesign, designRecipe,
    openRustling, openRustlingOverview, setRustling, markCorruption, advanceStage, maintenance,
    useOverdrive, startNewScene, rollFearDie, setFearDieDue,
    openCalendar,
    // Ferrond's date: api.calendar.getDate() → { day, week, year, month, beyond, named, whiteout, text, … }
    calendar: { ...calendarApi, open: openCalendar, openAnnouncement },
    // Expenses: amounts in Bits. get(actor) → { tier, custom, debt, charges }; set(actor, { tier, custom, debt });
    // addCharge(actor, { reason, amount, left }) – left = number of payments, empty = until removed.
    expenses: { get: expenseOf, set: setExpense, prices, setPrices, addCharge, updateCharge, removeCharge, collect: collectExpenses, open: openExpenses }
  };
});

// The Ikonis tab on Daggerheart's weapon sheet (needs the system's API and the translations).
Hooks.once("setup", registerIkonisTab);
// "Work on a Project" in Daggerheart's rest window makes one crafting roll ready.
Hooks.once("setup", registerDowntimeWatch);
// The armor part tab on Daggerheart's armor sheet.
Hooks.once("setup", registerArmorPartTab);

Hooks.once("ready", async () => {
  // "Sell" in the item menu (⋮ / right click) of scrap – on every character sheet class (Daggerheart, Sleek UI, …).
  registerContextMenuHooks(addSellOption);
  registerShopManagerRefresh();
  registerShopWindowRefresh();
  registerSellWindowRefresh();
  registerWorkbenchRefresh();
  registerCraftingOverviewRefresh();
  registerRecipeEditorRefresh();
  registerRustlingRefresh();
  registerRustlingOverviewRefresh();
  // The buttons on chat lines (Roll Finesse, Roll Fear Die, Advance …) follow the characters.
  registerNextSteps();
  // The calendar: redraw on every change of the world time; the date above the player list.
  registerCalendarClock();
  registerCalendarRefresh();
  registerCalendarDisplay();
  // Debyte Day, Mendurance Day, Whiteout: chat cards; 1/1 of a new year: Lumenwerk's announcement.
  registerCalendarCards();
  // Debyte Day: the CDBF collects every character's expenses.
  registerExpensesClock();
  registerExpensesRefresh(CALENDAR_HOOK);
  // The end of a combat is a new scene for the Rustlings in it (Overdrive is ready again).
  registerSceneReset();
  // The long rest of "Daggerheart: Quick Actions" (its own downtime window).
  registerQuickActionsWatch();
  // The downtime move "Study a Blueprint" in both rest windows (setting).
  await applyStudyMove();
  // Players see the Ferrond group only while a shop is open.
  Hooks.on(SHOP_HOOK, () => refreshControls());
  await applyCurrency();
  await applyTech();
  // Ferrond's own Ikonis replaces dh-ikonis: ask to switch it off, then remove its leftovers.
  await cleanUpDhIkonis();
  console.log(`${MODULE_ID} | Ready.`);
});

// The "Ferrond" group on the left (gear): Scrap Reward, Scrap Shack, the crafting and the Rustling overview.
Hooks.on("getSceneControlButtons", addFerrondControls);

Hooks.on("renderChatMessageHTML", (message, html) => {
  renderReleaseCard(message, html);
  renderShopCard(message, html, openShopWindow);
  renderBreakCard(message, html);
  renderDesignCard(message, html, openRecipeEditor);
  renderCywareCard(message, html);
  renderViolentCard(message, html);
  renderNextSteps(message, html);
});

// Sheets that draw their own inventory (Daggerheart Sleek UI): scrap and augments into own sections.
Hooks.on("renderCharacterSheet", sortScrapIntoLoot);
