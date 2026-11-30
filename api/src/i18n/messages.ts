const enUS = {
  'Authentication.Error': 'Authentication Error',
  'User.NullEntity': "The User can't be found",
  'ExceptionTitle.ValidationError': 'Validation Error',
  'User.EmailExists': 'There is already a user with this email',
  'User.EmptyPassword': 'Is necessary to inform the Password',
  'User.InvalidCredentials': 'Invalid Credentials',
  'User.InvalidRefreshToken': 'Invalid Refresh Token',
  'User.RefreshTokenRotationFailed':
    'It was not possible to renew the Refresh Token, please try again',
  'User.EmptyName': 'Is necessary to inform the Name',
  'User.EmptyEmail': 'Is necessary to inform the E-mail',
  'User.EmptyId': 'Is necessary to inform the Id',
  'User.InvalidPassword': 'The password entered is incorrect',
  'User.EmptyNewPasswordConfirmation': 'Is necessary to inform the New Password Confirmation',
  'User.InvalidNewPassword': 'Is necessary to inform the New Password',
  'User.PasswordConfirmationDifferent': 'New Password and Confirmation must be equal',
  'Project.NullEntity': "The Project can't be found",
  'Project.EmptyName': 'Is necessary to inform the Name',
  'Project.EmptyNewRelicId': 'Is necessary to inform the NewRelic Id',
  'Project.EmptyGitHubRepository': 'Is necessary to inform the GitHub Repository',
  'Project.InvalidGitHubRepository':
    "The GitHub Repository must be informed in the 'owner/repository' format",
  'Project.EmptyGitHubKeys': 'Is necessary to inform the GitHub Keys',
  'Project.EmptyGitHubAccessToken': 'Is necessary to inform the GitHub Access Token',
  'Project.EmptyPriorityBranch': 'Is necessary to inform the Priority Branch',
  'Project.NameExists': 'There is already a project with this name',
  'ErrorLog.AlreadyResolved': 'The error is already resolved',
};

export type MessageKey = keyof typeof enUS;

const ptBR: Record<MessageKey, string> = {
  'Authentication.Error': 'Erro de Autenticação',
  'User.NullEntity': 'O usuário não pode ser encontrado',
  'ExceptionTitle.ValidationError': 'Erro de validação',
  'User.EmailExists': 'Já existe um usuário com este e-mail',
  'User.EmptyPassword': 'A senha do usuário é obrigatória',
  'User.InvalidCredentials': 'Usuário e senha inválidos',
  'User.InvalidRefreshToken': 'Token de atualização inválido',
  'User.RefreshTokenRotationFailed':
    'Não foi possível renovar o Token de atualização, tente novamente',
  'User.EmptyName': 'É necessário informar o Nome',
  'User.EmptyEmail': 'É necessário informar o E-mail',
  'User.EmptyId': 'É necessário informar o Id',
  'User.InvalidPassword': 'A senha informada está incorreta',
  'User.EmptyNewPasswordConfirmation': 'É necessário informar a Confirmação da Nova Senha',
  'User.InvalidNewPassword': 'É necessário informar a Nova Senha',
  'User.PasswordConfirmationDifferent': 'A nova senha e a confirmação da senha precisam ser iguais',
  'Project.NullEntity': 'O projeto não pode ser encontrado',
  'Project.EmptyName': 'É necessário informar o Nome',
  'Project.EmptyNewRelicId': 'É necessário informar o Id do NewRelic',
  'Project.EmptyGitHubRepository': 'É necessário informar o Repositório do GitHub',
  'Project.InvalidGitHubRepository':
    "O Repositório do GitHub deve ser informado no formato 'owner/repository'",
  'Project.EmptyGitHubKeys': 'É necessário informar as Chaves do GitHub',
  'Project.EmptyGitHubAccessToken': 'É necessário informar o Token de Acesso do GitHub',
  'Project.EmptyPriorityBranch': 'É necessário informar a Branch Prioritária',
  'Project.NameExists': 'Já existe um projeto com este nome',
  'ErrorLog.AlreadyResolved': 'O erro já está resolvido',
};

export type Locale = 'en-US' | 'pt-BR';

/** Picks the first supported language of an Accept-Language header (en-US by default). */
export function resolveLocale(acceptLanguage: string | undefined): Locale {
  for (const entry of (acceptLanguage ?? '').split(',')) {
    const language = entry.split(';')[0]!.trim().toLowerCase();
    if (language.startsWith('pt')) return 'pt-BR';
    if (language.startsWith('en')) return 'en-US';
  }
  return 'en-US';
}

export function translate(key: MessageKey, locale: Locale): string {
  return (locale === 'pt-BR' ? ptBR : enUS)[key];
}
