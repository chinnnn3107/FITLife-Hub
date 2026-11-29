'use strict';
// SQL of EXERCISE. No business rule lives here. Exercises are reference data with no link to other tables (EXE-01).
// Every function takes `executor`: the transaction to use, or null to use the connection pool.
const { sql } = require('../../db/pool');
const { query } = require('../../db/unitOfWork');
const { ExerciseCategory, ExerciseLevel } = require('../../shared/enums');

function int(value) {
  return [sql.Int, value === undefined ? null : value];
}

const SELECT_EXERCISES = `
  SELECT x.ExerciseID, x.ExerciseName, x.Category, x.Level, x.Description,
         COUNT(*) OVER () AS TotalItems
    FROM dbo.EXERCISE x`;

function toExercise(row) {
  return {
    exerciseId: row.ExerciseID,
    exerciseName: row.ExerciseName,
    category: ExerciseCategory.toApi(row.Category),
    level: ExerciseLevel.toApi(row.Level),
    description: row.Description,
  };
}

// GET /exercises. filters: { category, level (database values), q }
async function listExercises(executor, filters, paging) {
  let search = null;
  if (filters.q) {
    search = '%' + filters.q + '%';
  }
  const result = await query(
    executor,
    `${SELECT_EXERCISES}
      WHERE (@category IS NULL OR x.Category = @category)
        AND (@level IS NULL OR x.Level = @level)
        AND (@q IS NULL OR x.ExerciseName LIKE @q)
      ORDER BY x.ExerciseName
      OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
    {
      category: [sql.VarChar(20), filters.category || null],
      level: [sql.VarChar(20), filters.level || null],
      q: [sql.NVarChar(110), search],
      offset: int(paging.offset),
      limit: int(paging.limit),
    },
  );
  const rows = result.recordset;
  let totalItems = 0;
  if (rows.length > 0) {
    totalItems = rows[0].TotalItems;
  }
  return { items: rows.map(toExercise), totalItems: totalItems };
}

// One exercise, or null.
async function findExercise(executor, exerciseId) {
  const result = await query(executor, `${SELECT_EXERCISES} WHERE x.ExerciseID = @id`, { id: int(exerciseId) });
  if (result.recordset.length === 0) {
    return null;
  }
  return toExercise(result.recordset[0]);
}

// true when another exercise already has this name (EXE-01). excludeExerciseId is the exercise being changed.
async function isNameUsed(executor, exerciseName, excludeExerciseId) {
  const result = await query(
    executor,
    `SELECT CAST(CASE WHEN EXISTS (
              SELECT 1 FROM dbo.EXERCISE WHERE ExerciseName = @name AND (@excludeId IS NULL OR ExerciseID <> @excludeId))
            THEN 1 ELSE 0 END AS BIT) AS Used`,
    { name: [sql.NVarChar(100), exerciseName], excludeId: int(excludeExerciseId) },
  );
  return result.recordset[0].Used;
}

// Returns the new exercise id.
async function insertExercise(executor, exercise) {
  const result = await query(
    executor,
    `INSERT INTO dbo.EXERCISE (ExerciseName, Category, Level, Description)
     VALUES (@name, @category, @level, @description);
     SELECT CAST(SCOPE_IDENTITY() AS INT) AS ExerciseID;`,
    {
      name: [sql.NVarChar(100), exercise.exerciseName],
      category: [sql.VarChar(20), ExerciseCategory.toDb(exercise.category)],
      level: [sql.VarChar(20), ExerciseLevel.toDb(exercise.level)],
      description: [sql.NVarChar(1000), exercise.description || null],
    },
  );
  return result.recordset[0].ExerciseID;
}

// `exercise` holds the final values: { exerciseName, category, level, description }.
async function updateExercise(executor, exerciseId, exercise) {
  await query(
    executor,
    `UPDATE dbo.EXERCISE
        SET ExerciseName = @name, Category = @category, Level = @level, Description = @description
      WHERE ExerciseID = @id`,
    {
      id: int(exerciseId),
      name: [sql.NVarChar(100), exercise.exerciseName],
      category: [sql.VarChar(20), ExerciseCategory.toDb(exercise.category)],
      level: [sql.VarChar(20), ExerciseLevel.toDb(exercise.level)],
      description: [sql.NVarChar(1000), exercise.description || null],
    },
  );
}

async function deleteExercise(executor, exerciseId) {
  await query(executor, 'DELETE FROM dbo.EXERCISE WHERE ExerciseID = @id', { id: int(exerciseId) });
}

module.exports = { listExercises, findExercise, isNameUsed, insertExercise, updateExercise, deleteExercise };
