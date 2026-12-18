import {
  DataTypes,
  Model,
  type Sequelize,
  type InferAttributes,
  type InferCreationAttributes,
  type CreationOptional,
} from 'sequelize';
import { getSequelize } from './db';
import type {
  CodebaseAnalysis,
  ExecutionRun,
  TestCase,
  TestExecutionResult,
  TestPriority,
  TestStep,
} from './types';

class UserBase extends Model<InferAttributes<UserBase>, InferCreationAttributes<UserBase>> {
  declare id: CreationOptional<string>;
  declare name: string;
  declare email: string;
  declare passwordHash: string;
  declare githubAccessTokenEnc: CreationOptional<string | null>;
  declare githubUsername: CreationOptional<string | null>;
  declare githubAvatarUrl: CreationOptional<string | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

class UserSessionBase extends Model<
  InferAttributes<UserSessionBase>,
  InferCreationAttributes<UserSessionBase>
> {
  declare id: CreationOptional<string>;
  declare userId: string;
  declare tokenHash: string;
  declare expiresAt: Date;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

class PasswordResetRecordBase extends Model<
  InferAttributes<PasswordResetRecordBase>,
  InferCreationAttributes<PasswordResetRecordBase>
> {
  declare id: CreationOptional<string>;
  declare userId: string;
  declare email: string;
  declare otpHash: string;
  declare resetTokenHash: CreationOptional<string | null>;
  declare attempts: CreationOptional<number>;
  declare expiresAt: Date;
  declare usedAt: CreationOptional<Date | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

class UserSettingBase extends Model<
  InferAttributes<UserSettingBase>,
  InferCreationAttributes<UserSettingBase>
> {
  declare id: CreationOptional<string>;
  declare userId: string;
  declare browserbaseApiKeyEnc: CreationOptional<string | null>;
  declare browserbaseProjectId: CreationOptional<string | null>;
  declare githubPatEnc: CreationOptional<string | null>;
  declare defaultTargetUrl: CreationOptional<string>;
  declare viewportWidth: CreationOptional<number>;
  declare viewportHeight: CreationOptional<number>;
  declare stepTimeoutMs: CreationOptional<number>;
  declare captureStepScreenshots: CreationOptional<boolean>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

class RepositoryProjectBase extends Model<
  InferAttributes<RepositoryProjectBase>,
  InferCreationAttributes<RepositoryProjectBase>
> {
  declare id: CreationOptional<string>;
  declare userId: string;
  declare fullName: string;
  declare owner: string;
  declare repo: string;
  declare branch: string;
  declare targetUrl: CreationOptional<string>;
  declare analysisJson: CodebaseAnalysis;
  declare analyzedAt: Date;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

class TestCaseRecordBase extends Model<
  InferAttributes<TestCaseRecordBase>,
  InferCreationAttributes<TestCaseRecordBase>
> {
  declare id: string;
  declare userId: string;
  declare projectId: CreationOptional<string | null>;
  declare repoFullName: CreationOptional<string>;
  declare title: string;
  declare category: string;
  declare priority: TestPriority;
  declare description: string;
  declare targetPath: string;
  declare sourceFilesJson: string[];
  declare stepsJson: TestStep[];
  declare playwrightScript: string;
  declare selected: boolean;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

class ExecutionRunRecordBase extends Model<
  InferAttributes<ExecutionRunRecordBase>,
  InferCreationAttributes<ExecutionRunRecordBase>
> {
  declare id: string;
  declare userId: string;
  declare repoFullName: string;
  declare targetUrl: string;
  declare status: 'running' | 'completed' | 'failed';
  declare browserbaseSessionId: CreationOptional<string | null>;
  declare liveViewUrl: CreationOptional<string | null>;
  declare replayUrl: CreationOptional<string | null>;
  declare recordingAvailable: CreationOptional<boolean>;
  declare totalTests: number;
  declare passedTests: number;
  declare failedTests: number;
  declare totalDurationMs: number;
  declare resultsJson: TestExecutionResult[];
  declare startedAt: Date;
  declare finishedAt: CreationOptional<Date | null>;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;
}

export type UserInstance = UserBase;
export type UserSessionInstance = UserSessionBase;
export type PasswordResetRecordInstance = PasswordResetRecordBase;
export type UserSettingInstance = UserSettingBase;
export type RepositoryProjectInstance = RepositoryProjectBase;
export type TestCaseRecordInstance = TestCaseRecordBase;
export type ExecutionRunRecordInstance = ExecutionRunRecordBase;

export interface DbModels {
  sequelize: Sequelize;
  User: typeof UserBase;
  UserSession: typeof UserSessionBase;
  PasswordResetRecord: typeof PasswordResetRecordBase;
  UserSetting: typeof UserSettingBase;
  RepositoryProject: typeof RepositoryProjectBase;
  TestCaseRecord: typeof TestCaseRecordBase;
  ExecutionRunRecord: typeof ExecutionRunRecordBase;
}

const globalModels = globalThis as typeof globalThis & {
  __verityDbModels?: DbModels;
  __verityDbInitPromise?: Promise<DbModels>;
  __verityDbInitSequelize?: Sequelize;
};

/**
 * Defines and binds all Sequelize models to the given Sequelize instance once,
 * returning fresh subclasses stored on globalThis so every Next.js route chunk
 * shares the exact same initialized model classes.
 */
function buildModels(sequelize: Sequelize): DbModels {
  class User extends UserBase {}
  class UserSession extends UserSessionBase {}
  class PasswordResetRecord extends PasswordResetRecordBase {}
  class UserSetting extends UserSettingBase {}
  class RepositoryProject extends RepositoryProjectBase {}
  class TestCaseRecord extends TestCaseRecordBase {}
  class ExecutionRunRecord extends ExecutionRunRecordBase {}

  User.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      name: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      email: {
        type: DataTypes.STRING(255),
        allowNull: false,
        unique: true,
      },
      passwordHash: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'password_hash',
      },
      githubAccessTokenEnc: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'github_access_token_enc',
      },
      githubUsername: {
        type: DataTypes.STRING(120),
        allowNull: true,
        field: 'github_username',
      },
      githubAvatarUrl: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'github_avatar_url',
      },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: 'User',
      tableName: 'users',
      underscored: true,
    }
  );

  UserSession.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'user_id',
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      tokenHash: {
        type: DataTypes.STRING(128),
        allowNull: false,
        unique: true,
        field: 'token_hash',
      },
      expiresAt: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'expires_at',
      },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: 'UserSession',
      tableName: 'user_sessions',
      underscored: true,
    }
  );

  PasswordResetRecord.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'user_id',
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      email: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      otpHash: {
        type: DataTypes.STRING(128),
        allowNull: false,
        field: 'otp_hash',
      },
      resetTokenHash: {
        type: DataTypes.STRING(128),
        allowNull: true,
        field: 'reset_token_hash',
      },
      attempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      expiresAt: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'expires_at',
      },
      usedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'used_at',
      },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: 'PasswordResetRecord',
      tableName: 'password_reset_requests',
      underscored: true,
    }
  );

  UserSetting.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
        unique: true,
        field: 'user_id',
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      browserbaseApiKeyEnc: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'browserbase_api_key_enc',
      },
      browserbaseProjectId: {
        type: DataTypes.STRING(200),
        allowNull: true,
        field: 'browserbase_project_id',
      },
      githubPatEnc: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'github_pat_enc',
      },
      defaultTargetUrl: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
        field: 'default_target_url',
      },
      viewportWidth: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1280,
        field: 'viewport_width',
      },
      viewportHeight: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 800,
        field: 'viewport_height',
      },
      stepTimeoutMs: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 12000,
        field: 'step_timeout_ms',
      },
      captureStepScreenshots: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        field: 'capture_step_screenshots',
      },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: 'UserSetting',
      tableName: 'user_settings',
      underscored: true,
    }
  );

  RepositoryProject.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'user_id',
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      fullName: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'full_name',
      },
      owner: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      repo: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      branch: {
        type: DataTypes.STRING(120),
        allowNull: false,
      },
      targetUrl: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
        field: 'target_url',
      },
      analysisJson: {
        type: DataTypes.JSONB,
        allowNull: false,
        field: 'analysis_json',
      },
      analyzedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'analyzed_at',
      },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: 'RepositoryProject',
      tableName: 'repository_projects',
      underscored: true,
    }
  );

  TestCaseRecord.init(
    {
      id: {
        type: DataTypes.STRING(120),
        primaryKey: true,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'user_id',
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      projectId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'project_id',
        references: { model: 'repository_projects', key: 'id' },
        onDelete: 'SET NULL',
      },
      repoFullName: {
        type: DataTypes.STRING(255),
        allowNull: false,
        defaultValue: '',
        field: 'repo_full_name',
      },
      title: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      category: {
        type: DataTypes.STRING(100),
        allowNull: false,
        defaultValue: 'Functional',
      },
      priority: {
        type: DataTypes.STRING(32),
        allowNull: false,
        defaultValue: 'High',
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
      },
      targetPath: {
        type: DataTypes.STRING(500),
        allowNull: false,
        defaultValue: '/',
        field: 'target_path',
      },
      sourceFilesJson: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: [],
        field: 'source_files_json',
      },
      stepsJson: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: [],
        field: 'steps_json',
      },
      playwrightScript: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '',
        field: 'playwright_script',
      },
      selected: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: 'TestCaseRecord',
      tableName: 'test_cases',
      underscored: true,
    }
  );

  ExecutionRunRecord.init(
    {
      id: {
        type: DataTypes.STRING(120),
        primaryKey: true,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'user_id',
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      repoFullName: {
        type: DataTypes.STRING(255),
        allowNull: false,
        defaultValue: '',
        field: 'repo_full_name',
      },
      targetUrl: {
        type: DataTypes.TEXT,
        allowNull: false,
        field: 'target_url',
      },
      status: {
        type: DataTypes.STRING(32),
        allowNull: false,
      },
      browserbaseSessionId: {
        type: DataTypes.STRING(160),
        allowNull: true,
        field: 'browserbase_session_id',
      },
      liveViewUrl: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'live_view_url',
      },
      replayUrl: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'replay_url',
      },
      recordingAvailable: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        field: 'recording_available',
      },
      totalTests: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        field: 'total_tests',
      },
      passedTests: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        field: 'passed_tests',
      },
      failedTests: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        field: 'failed_tests',
      },
      totalDurationMs: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
        field: 'total_duration_ms',
      },
      resultsJson: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: [],
        field: 'results_json',
      },
      startedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'started_at',
      },
      finishedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'finished_at',
      },
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: 'ExecutionRunRecord',
      tableName: 'execution_runs',
      underscored: true,
    }
  );

  User.hasMany(UserSession, { foreignKey: 'userId', as: 'sessions' });
  UserSession.belongsTo(User, { foreignKey: 'userId', as: 'user' });

  User.hasMany(PasswordResetRecord, { foreignKey: 'userId', as: 'passwordResets' });
  PasswordResetRecord.belongsTo(User, { foreignKey: 'userId', as: 'user' });

  User.hasOne(UserSetting, { foreignKey: 'userId', as: 'settings' });
  UserSetting.belongsTo(User, { foreignKey: 'userId', as: 'user' });

  User.hasMany(RepositoryProject, { foreignKey: 'userId', as: 'projects' });
  RepositoryProject.belongsTo(User, { foreignKey: 'userId', as: 'user' });

  User.hasMany(TestCaseRecord, { foreignKey: 'userId', as: 'testCases' });
  TestCaseRecord.belongsTo(User, { foreignKey: 'userId', as: 'user' });

  User.hasMany(ExecutionRunRecord, { foreignKey: 'userId', as: 'executionRuns' });
  ExecutionRunRecord.belongsTo(User, { foreignKey: 'userId', as: 'user' });

  return {
    sequelize,
    User,
    UserSession,
    PasswordResetRecord,
    UserSetting,
    RepositoryProject,
    TestCaseRecord,
    ExecutionRunRecord,
  };
}

export async function getDbModels(): Promise<DbModels> {
  const sequelize = getSequelize();

  if (
    globalModels.__verityDbInitPromise &&
    globalModels.__verityDbInitSequelize === sequelize
  ) {
    return globalModels.__verityDbInitPromise;
  }

  const models =
    globalModels.__verityDbModels && globalModels.__verityDbModels.sequelize === sequelize
      ? globalModels.__verityDbModels
      : buildModels(sequelize);

  globalModels.__verityDbModels = models;
  globalModels.__verityDbInitSequelize = sequelize;
  globalModels.__verityDbInitPromise = sequelize
    .authenticate()
    .then(() => sequelize.sync())
    .then(() => models)
    .catch((err) => {
      globalModels.__verityDbInitPromise = undefined;
      globalModels.__verityDbInitSequelize = undefined;
      throw err;
    });

  return globalModels.__verityDbInitPromise;
}

export function mapTestCaseRecord(rec: TestCaseRecordInstance): TestCase {
  return {
    id: rec.id,
    repoFullName: rec.repoFullName || '',
    projectId: rec.projectId || null,
    title: rec.title,
    category: rec.category,
    priority: rec.priority,
    description: rec.description,
    targetPath: rec.targetPath,
    sourceFiles: Array.isArray(rec.sourceFilesJson) ? rec.sourceFilesJson : [],
    steps: Array.isArray(rec.stepsJson) ? rec.stepsJson : [],
    playwrightScript: rec.playwrightScript,
    selected: rec.selected,
    updatedAt: rec.updatedAt ? rec.updatedAt.toISOString() : new Date().toISOString(),
  };
}

export function mapExecutionRunRecord(rec: ExecutionRunRecordInstance): ExecutionRun {
  return {
    id: rec.id,
    startedAt: rec.startedAt ? rec.startedAt.toISOString() : new Date().toISOString(),
    finishedAt: rec.finishedAt ? rec.finishedAt.toISOString() : undefined,
    targetUrl: rec.targetUrl,
    repoFullName: rec.repoFullName,
    status: rec.status,
    browserbaseSessionId: rec.browserbaseSessionId || undefined,
    liveViewUrl: rec.liveViewUrl || undefined,
    replayUrl: rec.replayUrl || undefined,
    recordingAvailable: rec.recordingAvailable,
    totalTests: rec.totalTests,
    passedTests: rec.passedTests,
    failedTests: rec.failedTests,
    totalDurationMs: rec.totalDurationMs,
    results: Array.isArray(rec.resultsJson) ? rec.resultsJson : [],
  };
}
