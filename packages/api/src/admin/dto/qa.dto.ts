import { IsString, Length } from 'class-validator';

export class QaDto {
  @IsString()
  @Length(3, 300)
  question!: string;

  @IsString()
  @Length(1, 2000)
  answer!: string;
}
