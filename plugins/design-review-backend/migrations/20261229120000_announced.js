exports.up = async knex => {
  await knex.schema.createTable('design_review_announced', table => {
    table.comment('Proposals that people were told about');
    table.string('id', 1024).primary();
  });
};

exports.down = async knex => {
  await knex.schema.dropTable('design_review_announced');
};
