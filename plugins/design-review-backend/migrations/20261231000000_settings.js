exports.up = async knex => {
  await knex.schema.createTable('design_review_settings', table => {
    table.comment(
      'Changes from the settings page. Rows are only added; the newest one of a key counts',
    );
    table.increments('id');
    table.string('key', 600).notNullable();
    table
      .text('value')
      .nullable()
      .comment('JSON. Null: the configuration file');
    table
      .boolean('kept')
      .notNullable()
      .comment('Written to keep a repository as it was, not by a click');
    table.string('changed_by', 255).notNullable();
    table.string('changed_at', 32).notNullable();
  });
};

exports.down = async knex => {
  await knex.schema.dropTable('design_review_settings');
};
