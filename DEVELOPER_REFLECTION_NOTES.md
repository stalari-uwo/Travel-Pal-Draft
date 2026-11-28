# Developer reflection: notes for the slide

The assignment asks for one slide covering the AI tools used, 3 to 5 real prompts, and a short reflection paragraph. Edit this to match what your group actually did.

## AI tools used
- Claude (web chat) to generate the first full draft of the app from our schema files
- *(add any others you used, e.g. GitHub Copilot Chat in VS Code for fixes)*

## Example prompts (the first two were actually used; add your own as you go)
1. "what do i need to give to create this" (with the Assignment 4 PDF attached)
2. "create a first draft of what we are looking for" (with our Assignment 2 report, Task 1 to Task 8 SQL files and the database export attached)
3. *(add a debugging prompt, e.g. pasting an error message you hit when running it on your machine)*
4. *(add a refinement prompt, e.g. asking for a UI change or an extra validation)*
5. *(optional)*

## Reflection points to write about (in your own words)
- **Did the AI get it right the first time?** The draft ran against our real database, but it needed checking against our schema. For example, `trip_id` is not AUTO_INCREMENT in our schema, so new IDs are generated with `MAX(trip_id) + 1`. Table names in our dump are lowercase.
- **How did we verify it?** We tested each feature in the browser, checked the rows in MySQL Workbench, and tried invalid inputs (empty name, end date before start date, unknown IDs, duplicate bookings).
- **Hardest bug:** *(fill in the real one you hit when running it yourselves)*
- **What we changed by hand:** *(list your own edits)*
