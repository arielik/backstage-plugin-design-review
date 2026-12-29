exports.up = async knex => {
  await knex.schema.createTable('design_review_sessions', table => {
    table.comment('Review sessions. Nothing else holds this data: back it up');
    table.string('id', 36).primary();
    table.string('title', 200).notNullable();
    table.string('starts_at', 32).notNullable();
    table.string('place', 500).nullable();
    table.string('state', 16).notNullable();
    table.integer('version').notNullable();
    table.string('created_by', 255).notNullable();
    table.string('created_at', 32).notNullable();
  });
  await knex.schema.createTable('design_review_entries', table => {
    table.comment('The agenda of each session');
    table.string('id', 36).primary();
    table
      .string('session_id', 36)
      .notNullable()
      .references('design_review_sessions.id');
    table.integer('position').notNullable();
    table.string('item_id', 1024).nullable().comment('Null for a topic');
    table.string('entity_ref', 512).nullable().comment('Who may read it');
    table.string('title', 500).notNullable();
    table.string('url', 1024).nullable();
    table.index('session_id');
  });
  await knex.schema.createTable('design_review_outcomes', table => {
    table.comment('Decisions. Rows are only added; the newest one counts');
    table.increments('id');
    table
      .string('entry_id', 36)
      .notNullable()
      .references('design_review_entries.id');
    table.string('result', 32).notNullable();
    table.string('decided_by', 200).nullable();
    table.text('note').nullable();
    table.text('until').nullable();
    table.integer('revision').nullable();
    table.string('recorded_by', 255).notNullable();
    table.string('recorded_at', 32).notNullable();
    table.string('closed_at', 32).nullable().comment('The file shows it');
    table.string('closed_by', 255).nullable().comment('Null: the plugin');
    table.index('entry_id');
  });
};

exports.down = async knex => {
  await knex.schema.dropTable('design_review_outcomes');
  await knex.schema.dropTable('design_review_entries');
  await knex.schema.dropTable('design_review_sessions');
};
