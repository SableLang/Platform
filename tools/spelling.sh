#!/bin/sh
# Finds British spellings in the files git has, their names included: names,
# messages, comments and text are in US spelling (AGENTS.md). The words are in
# tools/spelling.txt and the names from outside that keep theirs in
# tools/spelling-exceptions.txt. Prints each place with what to write, and
# fails where there is one. With --fix it writes them itself: read the
# difference then, since a name of somebody else's may be among them.
#
#     tools/spelling.sh [--fix] [file ...]
set -u
cd "$(dirname "$0")/.." || exit 2
fix=0
if [ "${1:-}" = --fix ]; then
    fix=1
    shift
fi

FIX=$fix exec perl - "$@" <<'PERL'
use strict;
use warnings;

my $fix = $ENV{FIX};
my @rules;
my @all;
open(my $words, '<', 'tools/spelling.txt') or die "tools/spelling.txt: $!\n";
while (<$words>) {
    chomp;
    next if /^\s*(#|$)/;
    my ($british, $us) = / = / ? split(/ = /, $_, 2) : die "tools/spelling.txt:$.: no ' = '\n";
    # Small letters are small ones even where the case is let go.
    $british =~ s/\[a-z\]/(?-i:[a-z])/g;
    push @rules, [qr/$british/i, $us];
    push @all, $british;
}

# Any of them, for the lines that have none.
my $any = join('|', map { "(?:$_)" } @all);
$any = qr/$any/i;

my @names;
open(my $list, '<', 'tools/spelling-exceptions.txt') or die "tools/spelling-exceptions.txt: $!\n";
while (<$list>) {
    s/#.*//;
    push @names, [quotemeta($1), $2 // ''] if /^\s*(\S(?:.*?\S)?)(?:\s+@\s+(\S+))?\s*$/;
}

# The names that keep their spelling in a file, longest first.
sub kept {
    my ($file) = @_;
    my @here = map { $_->[0] } grep { index($file, $_->[1]) == 0 } @names;
    return @here ? join('|', sort { length($b) <=> length($a) } @here) : '(?!)';
}

# What stands for the letters, in their case; none where they are two words of
# a name ('signalLed') or no word at all.
sub us {
    my ($found, $text) = @_;
    return lc $text if $found eq lc $found;
    return uc $text if $found eq uc $found;
    return ucfirst lc $text if $found eq ucfirst lc $found;
    return undef;
}

my $kept;
sub spell {
    my ($text, $where) = @_;
    return ($text, 0) if $text !~ $any;

    my $count = 0;
    my @parts = split /((?:(?<![A-Za-z0-9_])|(?=\.))(?:$kept)(?:(?![A-Za-z0-9_])|(?<=:)))/, $text;
    for my $part (0 .. $#parts) {
        next if $part % 2;
        for my $rule (@rules) {
            my ($british, $us) = @$rule;
            $parts[$part] =~ s{$british}{
                my ($found, @groups) = ($&, $1, $2);
                (my $said = $us) =~ s/\$(\d)/$groups[$1 - 1] \/\/ ''/ge;
                my $written = us($found, $said);
                if (defined $written) {
                    $count++;
                    print "$where: '$found' is '$written'\n" unless $fix;
                }
                $written // $found;
            }gex;
        }
    }

    return (join('', @parts), $count);
}

my @files = @ARGV;
if (!@files) {
    @files = split /\0/, `git ls-files -z`;
}

my $all = 0;
for my $file (@files) {
    next if $file =~ m{^tools/spelling} || !-f $file || -B $file && -s $file;
    $kept = kept($file);
    my ($name, $renamed) = spell($file, $file);
    $all += $renamed;
    open(my $in, '<:raw', $file) or die "$file: $!\n";
    my @lines = <$in>;
    close $in;
    my $count = 0;
    for my $i (0 .. $#lines) {
        # A line of base64 has any letters in it.
        next if $lines[$i] =~ m{[A-Za-z0-9+/]{90}};
        my ($spelled, $found) = spell($lines[$i], "$file:" . ($i + 1));
        $lines[$i] = $spelled;
        $count += $found;
    }

    $all += $count;
    if ($fix && $count) {
        open(my $out, '>:raw', $file) or die "$file: $!\n";
        print $out @lines;
        close $out;
    }

    system('git', 'mv', $file, $name) == 0 || die if $fix && $renamed;
}

print $fix ? "$all fixed\n" : "$all British spellings\n" if $all;
exit($all && !$fix ? 1 : 0);
PERL
