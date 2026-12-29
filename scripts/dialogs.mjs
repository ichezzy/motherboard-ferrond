/**
 * Every question of the module, in one form: what will happen in large type, the consequence below
 * it, and a main button that names the action ("Take apart", not "Yes").
 */
const L = key => game.i18n.localize(key);

/**
 * question, note, body: HTML – escape names before. img: the piece it is about. no: "Cancel" if left out.
 * Enter takes the main button; danger (something is lost for good): Enter leaves things as they are.
 * Resolves to true only for the main button.
 */
export async function ask({ title, icon, img = "", question = "", note = "", body = "", yes, yesIcon = "fa-check", no = "", danger = false, width = 460, classes = [] }) {
  const { escapeHTML } = foundry.utils;
  const text = question ? `<div class="mbf-ask">
      ${img ? `<img src="${escapeHTML(img)}" alt="">` : ""}
      <div><p class="mbf-ask-question">${question}</p>${note ? `<p class="mbf-ask-note">${note}</p>` : ""}</div>
    </div>` : "";
  const answer = await foundry.applications.api.DialogV2.confirm({
    window: { title, icon: `fa-solid ${icon}` },
    classes: ["mbf-ui", "mb-gm", ...classes],
    position: { width },
    content: `<div class="mb-gm-main">${text}${body}</div>`,
    yes: { label: yes, icon: `fa-solid ${yesIcon}`, default: !danger },
    no: { label: no || L("MBF.Dialog.Cancel"), default: danger },
    rejectClose: false
  });
  return answer === true;
}
