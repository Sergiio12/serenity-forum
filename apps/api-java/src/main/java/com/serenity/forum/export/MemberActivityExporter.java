package com.serenity.forum.export;

import com.serenity.forum.ignore.UserIgnore;
import com.serenity.forum.ignore.UserIgnoreRepository;
import com.serenity.forum.moderation.Appeal;
import com.serenity.forum.moderation.AppealRepository;
import com.serenity.forum.moderation.Report;
import com.serenity.forum.moderation.ReportRepository;
import com.serenity.forum.poll.PollVote;
import com.serenity.forum.poll.PollVoteRepository;
import com.serenity.forum.post.PostReaction;
import com.serenity.forum.post.PostReactionRepository;
import com.serenity.forum.post.PostThanks;
import com.serenity.forum.post.PostThanksRepository;
import com.serenity.forum.tag.TagWatch;
import com.serenity.forum.tag.TagWatchRepository;
import com.serenity.forum.trophy.UserTrophy;
import com.serenity.forum.trophy.UserTrophyRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.watch.ThreadWatch;
import com.serenity.forum.watch.ThreadWatchRepository;
import java.util.List;
import java.util.function.Function;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Component;

/**
 * The {@link MemberExportDto.Activity} part of the export: what the member
 * watches, ignores, voted, reacted to, thanked, appealed or reported, and the
 * trophies earned. Nothing technical the server keeps about the account
 * (addresses, push subscriptions, staff notes, safety signals) belongs here
 * (S-57). Same cap and same truncation flag as the rest of the document; the
 * member's own words stay in {@link MemberExportService}.
 */
@Component
public class MemberActivityExporter {

    private final ThreadWatchRepository threadWatches;
    private final TagWatchRepository tagWatches;
    private final UserIgnoreRepository ignores;
    private final PollVoteRepository votes;
    private final PostReactionRepository reactions;
    private final PostThanksRepository thanks;
    private final AppealRepository appeals;
    private final ReportRepository reports;
    private final UserTrophyRepository trophies;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public MemberActivityExporter(ThreadWatchRepository threadWatches, TagWatchRepository tagWatches,
            UserIgnoreRepository ignores, PollVoteRepository votes, PostReactionRepository reactions,
            PostThanksRepository thanks, AppealRepository appeals, ReportRepository reports,
            UserTrophyRepository trophies) {
        this.threadWatches = threadWatches;
        this.tagWatches = tagWatches;
        this.ignores = ignores;
        this.votes = votes;
        this.reactions = reactions;
        this.thanks = thanks;
        this.appeals = appeals;
        this.reports = reports;
        this.trophies = trophies;
    }

    /** Collects the activity of one member; {@code cap} must allow one row past the section cap. */
    public MemberExportDto.Activity of(ForumUser member, Pageable cap) {
        Long id = member.getId();
        return new MemberExportDto.Activity(
                section(threadWatches.findByUserIdForExport(id, cap), MemberActivityExporter::toDto),
                section(tagWatches.findByUserId(id), (TagWatch watch) -> watch.getTag().getTitle()),
                section(ignores.findByIgnorerId(id), (UserIgnore ignore) -> ignore.getIgnored().getUsername()),
                section(votes.findByUserIdForExport(id, cap), MemberActivityExporter::toDto),
                section(reactions.findByUserIdForExport(id, cap), MemberActivityExporter::toDto),
                section(thanks.findByUserIdForExport(id, cap), MemberActivityExporter::toDto),
                section(appeals.findByUserIdOrderByCreatedAtDesc(id, cap), MemberActivityExporter::toDto),
                section(reports.findByReporterIdOrderByCreatedAtDesc(id, cap), MemberActivityExporter::toDto),
                section(trophies.findByUserWithDefinition(id), MemberActivityExporter::toDto));
    }

    static <E, T> MemberExportDto.Section<T> section(List<E> rows, Function<E, T> mapper) {
        boolean truncated = rows.size() > MemberExportService.SECTION_CAP;
        List<T> items = rows.stream().limit(MemberExportService.SECTION_CAP).map(mapper).toList();
        return new MemberExportDto.Section<>(items, items.size(), truncated);
    }

    private static MemberExportDto.ExportedWatch toDto(ThreadWatch watch) {
        return new MemberExportDto.ExportedWatch(watch.getThread().getPublicKey(), watch.getThread().getTitle(),
                watch.getCreatedAt(), watch.getLastReadAt());
    }

    private static MemberExportDto.ExportedPollVote toDto(PollVote vote) {
        return new MemberExportDto.ExportedPollVote(vote.getPoll().getThread().getPublicKey(),
                vote.getPoll().getQuestion(), vote.getOption().getLabel(), vote.getVotedAt());
    }

    private static MemberExportDto.ExportedReaction toDto(PostReaction reaction) {
        return new MemberExportDto.ExportedReaction(reaction.getPost().getPublicKey(),
                reaction.getPost().getThread().getTitle(), reaction.getType().name(), reaction.getCreatedAt());
    }

    private static MemberExportDto.ExportedThanks toDto(PostThanks given) {
        return new MemberExportDto.ExportedThanks(given.getPost().getPublicKey(),
                given.getPost().getThread().getTitle(), given.getCreatedAt());
    }

    private static MemberExportDto.ExportedAppeal toDto(Appeal appeal) {
        return new MemberExportDto.ExportedAppeal(appeal.getMessage(), appeal.getStatus().name(),
                appeal.getCreatedAt(), appeal.getResolvedAt());
    }

    private static MemberExportDto.ExportedReport toDto(Report report) {
        return new MemberExportDto.ExportedReport(report.getCategory(), report.getReason(),
                report.getStatus().name(), report.getCreatedAt());
    }

    private static MemberExportDto.ExportedTrophy toDto(UserTrophy trophy) {
        return new MemberExportDto.ExportedTrophy(trophy.getDefinition().getCode(),
                trophy.getDefinition().getTitle(), trophy.getAwardedAt());
    }
}
